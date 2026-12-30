# policy-auditor

FastAPI microservice that audits an expense claim against the company's own policy using
retrieval-augmented generation, and returns findings that cite the exact policy clause.

Pipeline: **section-aware chunking → embeddings → multi-query retrieval → computed facts →
Claude (structured output) → grounding guard**.

- Policies (PDF, text, Markdown) are split by headings so citations read "4.2 Client and team meals"
- Embeddings: Voyage AI when `VOYAGE_API_KEY` is set, otherwise a dependency-free hashing embedder
- Several focused retrieval queries per claim (category limits, receipt rules, line items)
- Numbers the model should not compute (per-person amount, submission delay, weekday, tip %) are
  computed in code and passed as facts
- Violations without a valid citation are downgraded; verdict and risk score are kept consistent
- Claim text is escaped and treated as untrusted data (prompt-injection hygiene)
- Policies are scoped to the organization that indexed them

```bash
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
uvicorn app.main:app --reload --port 8002         # docs at http://localhost:8002/docs
pytest -q
python -m evals.run_eval --retrieval-only         # free: recall of expected policy sections
python -m evals.run_eval                          # verdict accuracy + citation recall (costs credits)
```

Without `MONGODB_URI` the service keeps policies in memory, which is fine for local development.
