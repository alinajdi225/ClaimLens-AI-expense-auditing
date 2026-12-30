"""Multi-query retrieval over a policy's chunks.

A single claim touches several policy areas (category limits, receipt rules, alcohol, approvals),
so several focused queries are embedded and each chunk keeps its best score across them.
"""

from dataclasses import dataclass

import numpy as np

from .embeddings import Embedder
from .store import StoredChunk, StoredPolicy

CATEGORY_HINTS = {
    "meals": "meal limits per person, client dinners, team meals, alcohol, tips and gratuity",
    "travel": "airfare class, flight booking, travel approval, per diem",
    "lodging": "hotel nightly rate limits, accommodation, room upgrades",
    "ground_transport": "taxi, ride share, rental car, mileage, parking",
    "office_supplies": "office supplies, equipment purchases, hardware",
    "software": "software subscriptions, SaaS licences, IT approval",
    "entertainment": "client entertainment, gifts, events, alcohol",
    "training": "training, conferences, courses, certification",
    "other": "reimbursable and non-reimbursable expenses",
}


@dataclass
class Retrieved:
    chunk: StoredChunk
    score: float


def build_queries(claim: dict) -> list[str]:
    receipt = claim.get("receipt") or {}
    category = claim.get("category") or "other"
    items = ", ".join(li.get("description", "") for li in receipt.get("line_items") or [])[:400]

    queries = [
        f"{category.replace('_', ' ')} expense: {claim.get('title', '')}. {claim.get('business_purpose', '')}",
        f"Policy limits for {category.replace('_', ' ')}: {CATEGORY_HINTS.get(category, CATEGORY_HINTS['other'])}",
        "Receipt requirements, submission deadline, itemised receipts, approval thresholds",
    ]
    if items:
        queries.append(f"Allowed and prohibited items: {items}")
    return [q for q in queries if q.strip()]


def retrieve(policy: StoredPolicy, queries: list[str], embedder: Embedder, top_k: int) -> tuple[list[Retrieved], dict]:
    if not policy.chunks:
        return [], {"model": embedder.name, "tokens": 0, "cost_usd": 0.0}

    result = embedder.embed(queries, kind="query")
    scores = result.vectors @ policy.matrix().T  # (queries, chunks) cosine similarities
    best = scores.max(axis=0)
    order = np.argsort(-best)[:top_k]

    retrieved = [Retrieved(policy.chunks[i], float(best[i])) for i in order]
    # Present excerpts in document order: easier for the model to read policy structure.
    retrieved.sort(key=lambda r: r.chunk.index)
    return retrieved, {"model": result.model, "tokens": result.tokens, "cost_usd": result.cost_usd}
