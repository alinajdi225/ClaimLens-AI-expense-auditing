"""Field-level accuracy eval for the receipt extractor.

Usage (from services/receipt-extractor, with ANTHROPIC_API_KEY set):
    python -m evals.run_eval                     # uses evals/dataset/labels.json
    python -m evals.run_eval --limit 5 --model claude-haiku-5-5

Each labels.json entry: {"file": "receipt-01.jpg", "expected": {"merchant_name": ..., "total": ..., ...}}
Only the fields present in "expected" are scored. This spends real API credits.
"""

import argparse
import base64
import json
import mimetypes
import statistics
import sys
import time
from dataclasses import replace
from pathlib import Path

from app.config import get_settings
from app.llm import ClaudeReceiptLLM, ExtractionError
from app.schemas import ReceiptData
from app.validation import validate_receipt

HERE = Path(__file__).parent
NUMERIC = {"subtotal", "tax", "tip", "total"}


def normalise(value):
    if isinstance(value, str):
        return " ".join(value.lower().replace("&", "and").split())
    return value


def field_matches(field: str, expected, actual) -> bool:
    if field in NUMERIC:
        return expected is None and actual is None or (
            expected is not None and actual is not None and abs(float(expected) - float(actual)) < 0.011
        )
    if field == "merchant_name" and expected and actual:
        e, a = normalise(expected), normalise(actual)
        return e in a or a in e  # "Starbucks" vs "Starbucks Coffee #1234"
    return normalise(expected) == normalise(actual)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--labels", default=str(HERE / "dataset" / "labels.json"))
    parser.add_argument("--model", default=None)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    labels_path = Path(args.labels)
    if not labels_path.exists():
        print(f"No labels file at {labels_path}. See evals/README.md.")
        return 1
    cases = json.loads(labels_path.read_text())[: args.limit]

    settings = get_settings()
    if args.model:
        settings = replace(settings, model=args.model)
    llm = ClaudeReceiptLLM(settings)

    per_field: dict[str, list[bool]] = {}
    latencies, costs, rows = [], [], []
    failures = 0

    for case in cases:
        path = labels_path.parent / case["file"]
        media_type = mimetypes.guess_type(path.name)[0] or "image/jpeg"
        b64 = base64.standard_b64encode(path.read_bytes()).decode()
        started = time.perf_counter()
        try:
            result = llm.extract(b64, media_type)
            receipt = validate_receipt(ReceiptData.model_validate(result.data))
        except (ExtractionError, ValueError) as e:
            failures += 1
            rows.append({"file": case["file"], "error": str(e)})
            print(f"FAIL  {case['file']}: {e}")
            continue

        latencies.append(time.perf_counter() - started)
        costs.append(result.cost_usd)
        got = receipt.model_dump()
        mismatches = {}
        for field, expected in case["expected"].items():
            ok = field_matches(field, expected, got.get(field))
            per_field.setdefault(field, []).append(ok)
            if not ok:
                mismatches[field] = {"expected": expected, "got": got.get(field)}
        rows.append({"file": case["file"], "mismatches": mismatches, "warnings": receipt.warnings})
        print(f"{'OK   ' if not mismatches else 'DIFF '} {case['file']}  {mismatches or ''}")

    scored = [ok for results in per_field.values() for ok in results]
    report = {
        "model": settings.model,
        "cases": len(cases),
        "failures": failures,
        "field_accuracy": {f: round(sum(v) / len(v), 3) for f, v in sorted(per_field.items())},
        "overall_field_accuracy": round(sum(scored) / len(scored), 3) if scored else None,
        "exact_receipts": sum(1 for r in rows if r.get("mismatches") == {}),
        "median_latency_s": round(statistics.median(latencies), 2) if latencies else None,
        "total_cost_usd": round(sum(costs), 4),
        "rows": rows,
    }

    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"extractor-{settings.model}-{int(time.time())}.json"
    out.write_text(json.dumps(report, indent=2))

    print("\n=== Receipt extraction eval ===")
    print(f"model:                 {report['model']}")
    print(f"cases / failures:      {report['cases']} / {failures}")
    print(f"overall field accuracy {report['overall_field_accuracy']}")
    for field, acc in report["field_accuracy"].items():
        print(f"  {field:<18} {acc}")
    print(f"fully correct receipts {report['exact_receipts']}/{len(cases)}")
    print(f"median latency         {report['median_latency_s']}s   total cost ${report['total_cost_usd']}")
    print(f"report written to      {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
