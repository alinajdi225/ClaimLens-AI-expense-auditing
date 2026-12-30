"""Eval for the policy auditor against the sample policy (samples/expense-policy.md).

    python -m evals.run_eval --retrieval-only   # free: recall@k of the expected policy sections
    python -m evals.run_eval                    # full audit with Claude (spends API credits)

Reports retrieval recall, verdict accuracy, a confusion matrix and citation recall
(did the findings cite the sections a human auditor would cite?).
"""

import argparse
import json
import sys
import time
from collections import Counter
from dataclasses import replace
from pathlib import Path

from app.chunking import chunk_policy
from app.config import get_settings
from app.embeddings import build_embedder
from app.facts import compute_facts
from app.grounding import ground_findings
from app.llm import AuditError, ClaudeAuditLLM
from app.retrieval import build_queries, retrieve
from app.schemas import ClaimInput, RawAudit
from app.store import StoredChunk, StoredPolicy

HERE = Path(__file__).parent
POLICY = HERE.parents[2] / "samples" / "expense-policy.md"
VERDICTS = ["compliant", "needs_review", "violation"]


def section_matches(expected: str, actual: str) -> bool:
    # "2. Receipts and Submission" should match "2. Receipts and Submission" and sub-chunks of it.
    return actual.lower().startswith(expected.lower()) or expected.lower().startswith(actual.lower())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--retrieval-only", action="store_true")
    parser.add_argument("--model", default=None)
    parser.add_argument("--top-k", type=int, default=None)
    args = parser.parse_args()

    settings = get_settings()
    if args.model:
        settings = replace(settings, model=args.model)
    top_k = args.top_k or settings.top_k

    embedder = build_embedder(settings.voyage_api_key, settings.voyage_model)
    chunks = chunk_policy(POLICY.read_text(encoding="utf-8"), title="Expense Policy")
    vectors = embedder.embed([f"{c.section}\n{c.text}" for c in chunks], kind="document").vectors
    policy = StoredPolicy(
        "eval", "eval", "Expense Policy", embedder.name,
        [StoredChunk(c.index, c.section, c.text, vectors[i]) for i, c in enumerate(chunks)],
    )
    cases = json.loads((HERE / "cases.json").read_text())
    llm = None if args.retrieval_only else ClaudeAuditLLM(settings)

    retrieval_hits = retrieval_total = 0
    citation_hits = citation_total = 0
    correct = 0
    confusion: Counter = Counter()
    cost = 0.0
    rows = []

    for case in cases:
        claim = ClaimInput.model_validate(case["claim"]).model_dump()
        retrieved, _ = retrieve(policy, build_queries(claim), embedder, top_k)
        got_sections = [r.chunk.section for r in retrieved]
        for exp in case["expected_sections"]:
            retrieval_total += 1
            retrieval_hits += any(section_matches(exp, s) for s in got_sections)

        row = {"id": case["id"], "retrieved": got_sections}
        if llm:
            excerpts = {r.chunk.index: {"id": r.chunk.index, "section": r.chunk.section, "text": r.chunk.text} for r in retrieved}
            try:
                result = llm.audit(list(excerpts.values()), claim, compute_facts(claim))
                findings, verdict, score = ground_findings(RawAudit.model_validate(result.data), excerpts)
            except (AuditError, ValueError) as e:
                print(f"FAIL  {case['id']}: {e}")
                rows.append({**row, "error": str(e)})
                continue
            cost += result.cost_usd
            cited = {c.section for f in findings for c in f.citations}
            for exp in case["expected_sections"]:
                citation_total += 1
                citation_hits += any(section_matches(exp, s) for s in cited)
            ok = verdict == case["expected_verdict"]
            correct += ok
            confusion[(case["expected_verdict"], verdict)] += 1
            row.update(verdict=verdict, expected=case["expected_verdict"], risk=score, cited=sorted(cited))
            print(f"{'OK  ' if ok else 'MISS'}  {case['id']:<32} expected={case['expected_verdict']:<12} got={verdict} ({score})")
        rows.append(row)

    print("\n=== Policy auditor eval ===")
    print(f"embedder:            {embedder.name}   top_k={top_k}   chunks={len(chunks)}")
    print(f"retrieval recall@k:  {retrieval_hits}/{retrieval_total} = {retrieval_hits / retrieval_total:.0%}")
    report = {"embedder": embedder.name, "top_k": top_k, "retrieval_recall": retrieval_hits / retrieval_total, "rows": rows}

    if llm:
        n = len(cases)
        print(f"model:               {settings.model}")
        print(f"verdict accuracy:    {correct}/{n} = {correct / n:.0%}")
        print(f"citation recall:     {citation_hits}/{citation_total} = {citation_hits / max(1, citation_total):.0%}")
        print(f"total cost:          ${cost:.4f}")
        print("confusion (rows = expected, cols = predicted):")
        print("                " + "".join(f"{v:>14}" for v in VERDICTS))
        for exp in VERDICTS:
            print(f"{exp:>16}" + "".join(f"{confusion[(exp, got)]:>14}" for got in VERDICTS))
        report.update(
            model=settings.model,
            verdict_accuracy=correct / n,
            citation_recall=citation_hits / max(1, citation_total),
            cost_usd=round(cost, 4),
        )

    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"auditor-{int(time.time())}.json"
    out.write_text(json.dumps(report, indent=2))
    print(f"report written to    {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
