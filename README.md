# ClaimLens: AI Expense Auditing

> Upload a receipt. AI reads it, checks it against **your company's own expense policy**, cites the
> exact clause it broke, and routes it to a manager, riskiest first.

A full-stack MERN platform with **two Python AI microservices**: a Claude vision receipt
extractor and a retrieval-augmented (RAG) policy auditor. The Express API is the gateway:
it handles auth, roles, the approval workflow and file storage, and it logs the cost and
latency of every AI call.

![CI](https://github.com/alinajdi225/ClaimLens-AI-expense-auditing/actions/workflows/ci.yml/badge.svg)
![Node](https://img.shields.io/badge/Node-22-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Claude](https://img.shields.io/badge/Claude%20API-D97757)

<!-- After deploying, add:  **Live demo:** https://your-app.vercel.app · one-click demo logins on the sign-in page -->
<!-- Screenshots: add docs/screenshots/*.png (dashboard, claim detail with citations, review queue) and reference them here -->

---

## What it does

| For employees | For managers | For admins / finance |
|---|---|---|
| Drop a receipt photo or PDF; merchant, date, totals, tax, tip and line items are filled in | A review queue sorted by AI risk score | Upload the expense policy (PDF or text); it is indexed for retrieval |
| See instantly whether the claim is compliant, and why | Every finding cites the policy clause it relies on | Auto-approve small, compliant claims |
| Fix and resubmit when a manager asks for more info | Approve / reject / ask for info, with notes | **AI usage** page: calls, success rate, tokens, cost, avg and p95 latency per service |
| | Duplicate and amount-mismatch detection | Team and role management, multi-tenant organizations |

## Architecture

```mermaid
flowchart LR
    U[React client] -- JWT --> API[Express API gateway]
    API --> DB[(MongoDB<br/>claims · users · GridFS files)]
    API -- service key --> EX[receipt-extractor<br/>FastAPI]
    API -- service key --> AU[policy-auditor<br/>FastAPI]
    EX --> C[Claude API<br/>vision + structured outputs]
    AU --> C
    AU --> VDB[(policy chunks<br/>+ embeddings)]
```

1. The employee uploads a receipt. The API stores it in GridFS and replies immediately with
   `processing`; the client polls.
2. **receipt-extractor** sends the image to Claude with a strict JSON schema, then validates the
   numbers in code (line items vs subtotal, subtotal + tax + tip vs total, dates, currency).
3. The API runs **deterministic rules** (duplicate submission, claimed amount vs receipt, future
   dates, low confidence).
4. **policy-auditor** retrieves the relevant policy sections (multi-query retrieval over
   section-aware chunks), computes facts such as amount per person and submission delay, and asks
   Claude for a verdict with findings that **cite chunk ids**. A grounding guard resolves the
   citations and downgrades any violation it cannot trace to the policy.
5. The API merges AI and rule findings, auto-approves if allowed, and puts the claim in the review queue.

More detail: [docs/architecture.md](docs/architecture.md) · [docs/api.md](docs/api.md)

## AI engineering highlights

- **Structured outputs end to end.** JSON-schema constrained responses, a retry on
  `schema_enforcement_failed`, explicit handling of `refusal` and `max_tokens`, and
  server-side refusal fallbacks.
- **The model reads, code calculates.** Arithmetic and date checks run in Python, not in the
  prompt. Pre-computed facts are passed to the auditor.
- **Grounded RAG.** Every warning or violation must cite retrieved policy text. Uncited
  "violations" are downgraded, and verdict and risk score are recomputed from what survives.
- **Prompt-injection hygiene.** Employee- and receipt-supplied text is escaped and passed as
  data. The eval set contains an injection attempt.
- **AI can't override hard rules.** A duplicate receipt is a violation even if the model says
  "compliant".
- **Graceful degradation.** If a service is down or times out, the claim goes to manual review
  with a clear status and a "Re-run AI" button. Stuck claims resume after a restart.
- **Observability and cost.** Tokens, cost and latency are recorded for every call, and the
  admin dashboard shows them.
- **Evals, not vibes.** There's a field-accuracy eval for the extractor and a verdict-accuracy,
  citation-recall and retrieval-recall eval for the auditor (see [Evaluation](#evaluation)).
- **Provider-agnostic seams.** The `ReceiptLLM`, `AuditLLM`, `Embedder` and `PolicyStore`
  interfaces make models, embedding providers and vector stores swappable and easy to test.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 19, Vite, React Router, TanStack Query, Tailwind CSS v4, Recharts, Lucide |
| API gateway | Node 22, Express, Mongoose, JWT, Zod validation, Multer, GridFS, Helmet, rate limiting |
| AI services | Python 3.12, FastAPI, Pydantic v2, Anthropic SDK (Claude), NumPy, pypdf, Voyage AI embeddings (optional) |
| Data | MongoDB (Atlas in production) |
| Quality | Vitest + Supertest + mongodb-memory-server, pytest, React Testing Library, GitHub Actions |
| Delivery | Docker / docker-compose, Render blueprint, Vercel |

## Repository layout

```
client/                    React app (Vite)
server/                    Express API gateway
  src/services/            AI client, claim pipeline, rule checks, GridFS storage
  scripts/seed.js          demo organization with sample data
services/
  receipt-extractor/       FastAPI · Claude vision · validation · eval
  policy-auditor/          FastAPI · chunking · embeddings · retrieval · grounding · eval
samples/expense-policy.md  sample policy used by tests, evals and the demo
docs/                      architecture, API reference, deployment
docker-compose.yml         the whole stack locally
render.yaml                one-click Render deployment
```

## Run it locally

### Option A: Docker (everything in one command)

```bash
cp .env.example .env        # add ANTHROPIC_API_KEY, JWT_SECRET, SERVICE_API_KEY
docker compose up --build
docker compose exec server node scripts/seed.js   # demo org + users
```

Open http://localhost:8080 and click one of the **demo login** buttons (Employee / Manager / Admin).

### Option B: Run each part

Prerequisites: Node 22+, Python 3.12, and a MongoDB (local or a free Atlas cluster).

```bash
# 1. AI services (two terminals)
cd services/receipt-extractor && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
.venv/bin/uvicorn app.main:app --port 8001

cd services/policy-auditor && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env && .venv/bin/uvicorn app.main:app --port 8002

# 2. API
cd server && npm install && cp .env.example .env   # set MONGODB_URI, JWT_SECRET, SERVICE_API_KEY
npm run seed && npm run dev                        # http://localhost:5000

# 3. Frontend
cd client && npm install && npm run dev            # http://localhost:5173
```

On Windows, use `.venv\Scripts\` instead of `.venv/bin/`. `SERVICE_API_KEY` must be the
same in the API and both services.

**Demo accounts** (created by the seed, password `Demo1234!`): `employee@demo.claimlens.dev`,
`manager@demo.claimlens.dev`, `admin@demo.claimlens.dev`. Seeded claims carry a **Sample**
badge and have pre-filled AI results. Every claim you upload goes through the real AI pipeline.

### Configuration notes

- Both services default to `CLAUDE_MODEL=claude-opus-5-6`. Claude Opus 5.6 requires your Claude
  organization to use 30-day data retention; under zero data retention, use `claude-opus-5-5`.
  `claude-haiku-5-5` is a much cheaper option for the extractor (measure it with the eval first).
- `VOYAGE_API_KEY` is optional. Without it the auditor uses a local hashing embedder, so the
  project runs with a single API key.

## Testing

```bash
cd server && npm test                       # 34 integration tests (in-memory MongoDB, AI mocked)
cd client && npm test                       # component tests
cd services/receipt-extractor && pytest -q  # 24 tests: API, validation rules, Claude wrapper
cd services/policy-auditor && pytest -q     # 21 tests: chunking, retrieval, facts, grounding, API
```

No test calls a paid API: the Claude SDK client is stubbed at the service boundary. CI runs all
suites plus the free retrieval eval on every push.

## Evaluation

| Eval | Command | Measures | Cost |
|---|---|---|---|
| Auditor retrieval | `python -m evals.run_eval --retrieval-only` | Recall@6 of the policy sections a human auditor would cite, over 13 labelled claims | free |
| Auditor end-to-end | `python -m evals.run_eval` | Verdict accuracy, confusion matrix, citation recall, cost | a few cents |
| Extractor | `python -m evals.run_eval` | Per-field accuracy on your own labelled receipts, latency, cost | a few cents |

Current result: **retrieval recall@6 = 93% (13/14)** with the zero-cost hashing embedder.
The end-to-end and extractor evals need an API key; see
[services/receipt-extractor/evals/README.md](services/receipt-extractor/evals/README.md) for
building a receipt set.

## Deployment

MongoDB Atlas + Render (API and AI services, via `render.yaml`) + Vercel (frontend), all on
free tiers. Step by step: [docs/deployment.md](docs/deployment.md).

## Roadmap

- Queue-based pipeline (BullMQ) and server-sent events instead of polling
- Multi-currency normalization for analytics
- "Ask the policy" Q&A for employees, reusing the auditor's retrieval
- MongoDB Atlas Vector Search backend for very large policy sets

## License

MIT, see [LICENSE](LICENSE).
