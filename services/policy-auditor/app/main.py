import base64
import binascii
import logging
import time
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, status
from pydantic import ValidationError

from .chunking import chunk_policy, extract_text
from .config import Settings, get_settings
from .embeddings import Embedder, HashingEmbedder, build_embedder
from .facts import compute_facts
from .grounding import ground_findings
from .llm import AuditError, AuditLLM, ClaudeAuditLLM
from .retrieval import build_queries, retrieve
from .schemas import (
    POLICY_MEDIA_TYPES,
    AuditRequest,
    AuditResponse,
    IndexPolicyRequest,
    IndexPolicyResponse,
    RawAudit,
    RetrievedChunk,
    Usage,
)
from .security import require_service_key
from .store import InMemoryPolicyStore, MongoPolicyStore, PolicyStore, StoredChunk, StoredPolicy

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("policy-auditor")

app = FastAPI(
    title="ClaimLens Policy Auditor",
    description="Retrieval-augmented compliance checks of expense claims against a company's own policy.",
    version="1.0.0",
)

MAX_POLICY_BYTES = 10 * 1024 * 1024


# --- Dependencies (overridden in tests) ---------------------------------------------------------

@lru_cache
def _store() -> PolicyStore:
    settings = get_settings()
    if settings.mongodb_uri:
        return MongoPolicyStore(settings.mongodb_uri)
    log.warning("MONGODB_URI not set: using an in-memory policy store (data is lost on restart)")
    return InMemoryPolicyStore()


@lru_cache
def _embedder() -> Embedder:
    settings = get_settings()
    return build_embedder(settings.voyage_api_key, settings.voyage_model)


@lru_cache
def _llm() -> AuditLLM:
    return ClaudeAuditLLM(get_settings())


def get_store() -> PolicyStore:
    return _store()


def get_embedder() -> Embedder:
    return _embedder()


def get_llm() -> AuditLLM:
    return _llm()


def embedder_for(policy: StoredPolicy, current: Embedder) -> Embedder:
    """Queries must be embedded with the same model the policy was indexed with."""
    if policy.embedder == current.name:
        return current
    if policy.embedder == HashingEmbedder.name:
        return HashingEmbedder()
    raise HTTPException(
        status.HTTP_409_CONFLICT,
        f"Policy was indexed with {policy.embedder} but the service now uses {current.name}; re-upload the policy.",
    )


# --- Routes ----------------------------------------------------------------------------------------

@app.get("/health")
def health(settings: Settings = Depends(get_settings), store: PolicyStore = Depends(get_store)):
    return {
        "status": "ok",
        "service": "policy-auditor",
        "model": settings.model,
        "embedder": get_embedder().name,
        "store": "ok" if store.ping() else "unreachable",
    }


@app.post("/v1/policies", response_model=IndexPolicyResponse, dependencies=[Depends(require_service_key)])
def index_policy(
    body: IndexPolicyRequest,
    store: PolicyStore = Depends(get_store),
    embedder: Embedder = Depends(get_embedder),
):
    started = time.perf_counter()
    if body.media_type not in POLICY_MEDIA_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"Unsupported media type {body.media_type}")
    try:
        content = base64.b64decode(body.content_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "content_base64 is not valid base64")
    if len(content) > MAX_POLICY_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Policy document is too large")

    try:
        text = extract_text(content, body.media_type)
    except Exception as e:  # pypdf raises a variety of errors on corrupt files
        raise HTTPException(422, f"Could not read the document: {e}")
    if len(text.strip()) < 50:
        raise HTTPException(
            422,
            "The document has almost no extractable text (is it a scanned image?)",
        )

    chunks = chunk_policy(text, title=body.title)
    embedded = embedder.embed([f"{c.section}\n{c.text}" for c in chunks], kind="document")
    store.save(
        StoredPolicy(
            policy_id=body.policy_id,
            organization_id=body.organization_id,
            title=body.title,
            embedder=embedder.name,
            chunks=[StoredChunk(c.index, c.section, c.text, embedded.vectors[i]) for i, c in enumerate(chunks)],
        )
    )
    log.info("indexed policy %s: %d chunks, %d chars", body.policy_id, len(chunks), len(text))

    return IndexPolicyResponse(
        policy_id=body.policy_id,
        chunk_count=len(chunks),
        characters=len(text),
        sections=list(dict.fromkeys(c.section for c in chunks)),
        embedder=embedder.name,
        usage=Usage(
            model=embedded.model,
            cost_usd=embedded.cost_usd,
            latency_ms=int((time.perf_counter() - started) * 1000),
            embedding_model=embedded.model,
            embedding_tokens=embedded.tokens,
        ),
    )


@app.delete("/v1/policies/{policy_id}", dependencies=[Depends(require_service_key)])
def delete_policy(policy_id: str, store: PolicyStore = Depends(get_store)):
    return {"deleted": store.delete(policy_id)}


@app.post("/v1/audit", response_model=AuditResponse, dependencies=[Depends(require_service_key)])
def audit_claim(
    body: AuditRequest,
    settings: Settings = Depends(get_settings),
    store: PolicyStore = Depends(get_store),
    embedder: Embedder = Depends(get_embedder),
    llm: AuditLLM = Depends(get_llm),
):
    started = time.perf_counter()
    policy = store.get(body.policy_id, body.organization_id)
    if policy is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Policy not found or not indexed")

    claim = body.claim.model_dump()
    query_embedder = embedder_for(policy, embedder)
    retrieved, emb_usage = retrieve(policy, build_queries(claim), query_embedder, settings.top_k)
    excerpts = {r.chunk.index: {"id": r.chunk.index, "section": r.chunk.section, "text": r.chunk.text} for r in retrieved}
    facts = compute_facts(claim)

    try:
        result = llm.audit(list(excerpts.values()), claim, facts)
    except AuditError as e:
        log.warning("audit failed: %s", e)
        raise HTTPException(e.status_code, str(e))

    try:
        raw = RawAudit.model_validate(result.data)
    except ValidationError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Model output did not match the audit schema")

    findings, verdict, risk_score = ground_findings(raw, excerpts)
    log.info(
        "audited claim %r: verdict=%s risk=%d findings=%d", body.claim.title, verdict, risk_score, len(findings)
    )

    return AuditResponse(
        verdict=verdict,
        risk_score=risk_score,
        summary=raw.summary,
        findings=findings,
        retrieved=[RetrievedChunk(chunk_id=r.chunk.index, section=r.chunk.section, score=round(r.score, 4)) for r in retrieved],
        usage=Usage(
            model=result.model,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
            cost_usd=round(result.cost_usd + emb_usage["cost_usd"], 6),
            latency_ms=int((time.perf_counter() - started) * 1000),
            embedding_model=emb_usage["model"],
            embedding_tokens=emb_usage["tokens"],
        ),
    )
