# API reference

## Express API (`/api`, JWT bearer auth)

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/auth/register` | public | Create an organization and its admin |
| POST | `/auth/login` | public | Email + password → JWT |
| GET | `/auth/me` | any | Current user and organization |
| GET | `/claims` | any | List claims. Query: `status`, `verdict`, `scope=mine\|all` (reviewers), `q`, `sort=newest\|oldest\|amount\|risk`, `page`, `limit` |
| POST | `/claims` | any | Multipart: `receipt` (JPG/PNG/WebP/GIF/PDF ≤ 5 MB), `title`, `businessPurpose`, `attendees`, optional `amount`, `currency`, `category`, `expenseDate`. Starts the AI pipeline, returns `201` with `status: processing` |
| GET | `/claims/:id` | owner, reviewers | Claim with extraction, audit and pipeline status |
| PATCH | `/claims/:id` | owner | Edit an open claim; re-runs the policy audit |
| DELETE | `/claims/:id` | owner | Delete a claim that is not approved |
| POST | `/claims/:id/review` | manager, admin | `{ decision: approved\|rejected\|needs_info, note }`. Not on your own claims; a note is required unless approving |
| POST | `/claims/:id/reprocess` | owner, reviewers | Re-run extraction and audit |
| GET | `/claims/:id/receipt` | owner, reviewers | Original receipt file (sandboxed CSP) |
| GET | `/policies` | any | Organization policies |
| POST | `/policies` | admin | Multipart `file` (PDF/TXT/MD ≤ 10 MB) + `title`, or JSON `{ title, text }`. Indexed by the auditor in the background |
| POST | `/policies/:id/activate` | admin | Make this the policy claims are audited against |
| POST | `/policies/:id/reindex` | admin | Re-index from the stored document |
| DELETE | `/policies/:id` | admin | Delete the policy and its vectors |
| GET | `/users` | manager, admin | Team members |
| POST | `/users` | admin | Add a member `{ name, email, password, role, department }` |
| PATCH | `/users/:id` | admin | Change `role`, `department`, `active` |
| PATCH | `/organization` | admin | `{ name, currency, autoApproveLimit }` |
| GET | `/analytics/summary?days=90` | any | Totals, by status / verdict / category / month, riskiest open claims (employees: own claims only) |
| GET | `/analytics/ai-usage?days=90` | admin | Calls, failures, tokens, cost, avg and p95 latency per service; live service health |

Errors are returned as `{ "error": { "message": "...", "details": [{ "path": "...", "message": "..." }] } }`.

## receipt-extractor (internal, `X-Service-Key`)

Interactive docs at `/docs` when running.

`POST /v1/extract`

```json
{ "file_base64": "<base64>", "media_type": "image/jpeg" }
```

Response:

```json
{
  "receipt": {
    "is_receipt": true,
    "merchant_name": "Blue Door Bistro",
    "transaction_date": "2026-11-04",
    "currency": "USD",
    "subtotal": 84.0, "tax": 6.72, "tip": 15.0, "total": 105.72,
    "payment_method": "card",
    "category": "meals",
    "line_items": [{ "description": "Pasta", "quantity": 2, "unit_price": 24.0, "amount": 48.0 }],
    "confidence": 0.94,
    "notes": [],
    "warnings": []
  },
  "usage": { "model": "claude-opus-5-6", "input_tokens": 1520, "output_tokens": 310, "cost_usd": 0.0123, "latency_ms": 2140 }
}
```

`warnings` come from deterministic validation (totals that don't add up, future dates, unknown
currency codes), not from the model.

## policy-auditor (internal, `X-Service-Key`)

`POST /v1/policies`: index a policy (replaces an existing index with the same id).

```json
{ "policy_id": "...", "organization_id": "...", "title": "Expense Policy", "content_base64": "<base64>", "media_type": "application/pdf" }
```

→ `{ "policy_id", "chunk_count", "characters", "sections": [...], "embedder", "usage" }`

`POST /v1/audit`

```json
{ "policy_id": "...", "organization_id": "...", "claim": { "title": "...", "business_purpose": "...", "attendees": 2, "claimed_amount": 240, "category": "meals", "receipt": { "merchant_name": "...", "total": 240, "line_items": [] } } }
```

→

```json
{
  "verdict": "violation",
  "risk_score": 85,
  "summary": "Over the per-person client meal limit.",
  "findings": [{
    "rule": "Client meal limit",
    "severity": "violation",
    "explanation": "120 USD per person exceeds the 90 USD limit.",
    "citations": [{ "chunk_id": 5, "section": "4.2 Client and team meals", "text": "Business meals with clients ... up to 90 USD per person ..." }]
  }],
  "retrieved": [{ "chunk_id": 5, "section": "4.2 Client and team meals", "score": 0.41 }],
  "usage": { "model": "claude-opus-5-6", "input_tokens": 3100, "output_tokens": 420, "cost_usd": 0.0208, "latency_ms": 4200, "embedding_model": "hashing-1024", "embedding_tokens": 0 }
}
```

`DELETE /v1/policies/{policy_id}` removes a policy's vectors. A policy is only visible to the
`organization_id` that indexed it.
