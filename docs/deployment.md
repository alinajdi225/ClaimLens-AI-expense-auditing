# Deployment

Production layout: **MongoDB Atlas** (database), **Render** (Express API + both AI services) and
**Vercel or Render Static** (React frontend). All have free tiers.

## 1. MongoDB Atlas

1. Create a free M0 cluster at https://cloud.mongodb.com.
2. Database Access → add a user. Network Access → allow `0.0.0.0/0` (Render IPs are dynamic).
3. Copy the connection string. You will use two databases on the same cluster:
   - `.../claimlens?retryWrites=true&w=majority` for the API
   - `.../claimlens_auditor?retryWrites=true&w=majority` for the policy auditor

## 2. Render (API + AI services)

1. Render dashboard → **New → Blueprint** → select this repository. `render.yaml` defines
   `claimlens-extractor`, `claimlens-auditor`, `claimlens-api` and `claimlens-web`.
2. Fill in the values marked `sync: false`:

| Service | Variable | Value |
|---|---|---|
| extractor, auditor | `ANTHROPIC_API_KEY` | from https://platform.claude.com |
| auditor | `MONGODB_URI` | Atlas URI, database `claimlens_auditor` |
| auditor | `VOYAGE_API_KEY` | optional, https://www.voyageai.com |
| api | `MONGODB_URI` | Atlas URI, database `claimlens` |
| api | `EXTRACTOR_URL` | `https://claimlens-extractor.onrender.com` |
| api | `AUDITOR_URL` | `https://claimlens-auditor.onrender.com` |
| api | `CLIENT_ORIGIN` | your frontend URL (comma-separate several) |
| web | `VITE_API_URL` | `https://claimlens-api.onrender.com` |

`SERVICE_API_KEY` is generated once in the `claimlens-shared` group and shared by all three
backend services. `JWT_SECRET` is generated automatically.

3. Check `https://claimlens-api.onrender.com/health` and the `/health` of both AI services.

> Free Render instances sleep after 15 minutes idle and take ~30–60 s to wake. The API uses a
> 120 s AI timeout and the claim falls back to manual review if a service is still asleep. Use
> "Re-run AI" on the claim, or "Re-index" on a policy, once it is awake.

## 3. Frontend on Vercel (alternative to Render Static)

1. Import the repo in Vercel, set **Root Directory** to `client`.
2. Framework preset: Vite. Add env var `VITE_API_URL=https://claimlens-api.onrender.com`.
3. `client/vercel.json` already rewrites all routes to `index.html`.
4. Add the Vercel URL to the API's `CLIENT_ORIGIN`.

## 4. Seed the demo organization

Run once from your machine against production, so recruiters can use the demo logins:

```bash
cd server
MONGODB_URI="<atlas uri>/claimlens" \
AUDITOR_URL="https://claimlens-auditor.onrender.com" \
SERVICE_API_KEY="<value from the claimlens-shared group>" \
JWT_SECRET=unused \
npm run seed
```

Re-running the seed resets only the demo organization.

## Docker (any VPS)

```bash
cp .env.example .env    # fill in ANTHROPIC_API_KEY, JWT_SECRET, SERVICE_API_KEY
docker compose up --build -d
docker compose exec server node scripts/seed.js
```

The app is served on port 8080 (nginx proxies `/api` to the API container).

## Cost control

- Every AI call's tokens and cost are on the **AI usage** page (admin).
- `CLAUDE_MODEL=claude-haiku-5-5` on the extractor is much cheaper; run the extractor eval
  to compare accuracy before switching.
- Set a monthly spend limit in the Claude Console.
