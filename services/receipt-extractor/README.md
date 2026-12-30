# receipt-extractor

FastAPI microservice that turns a receipt photo or PDF into validated, structured expense data
using Claude vision and JSON-schema structured outputs.

- `POST /v1/extract`: base64 image/PDF in, receipt fields + warnings + token usage and cost out
- Deterministic post-validation: line items vs subtotal, subtotal + tax + tip vs total, date
  sanity, ISO currency codes, money rounding
- Retries once on `schema_enforcement_failed`; handles refusals, truncation, rate limits and
  auth errors with clear HTTP statuses the gateway can act on
- Stateless, authenticated with the shared `X-Service-Key`

```bash
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
uvicorn app.main:app --reload --port 8001         # docs at http://localhost:8001/docs
pytest -q                                         # no API calls, the model is stubbed
python -m evals.run_eval                          # field accuracy on your labelled receipts (costs credits)
```
