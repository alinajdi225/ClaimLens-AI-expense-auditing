# Receipt extractor eval

Measures how accurately the extractor reads receipts, field by field.

1. Put 20–30 receipt photos or PDFs in `evals/dataset/`. Mix clean scans, crumpled phone photos,
   foreign currencies and a couple of non-receipts.
2. Copy `labels.example.json` to `labels.json` and write down the correct values for each file.
   Only the fields you list are scored.
3. Run it:

```bash
cd services/receipt-extractor
python -m evals.run_eval                       # default model from CLAUDE_MODEL
python -m evals.run_eval --model claude-haiku-5-5   # compare a cheaper model
```

The script prints per-field accuracy, how many receipts were read with no errors, median latency and total
cost, and writes a JSON report to `evals/results/` (git-ignored). Use the numbers in your README:
*"94% field accuracy on 25 real receipts, $0.01 per receipt"* is a strong portfolio line.

Running the eval calls the Claude API and costs money (cents for a 25-receipt set).
