# Render Deployment Guide — Backend

This guide prepares the existing backend for a **Render Free Docker Web Service**. The frontend is deployed separately on Vercel and is intentionally out of scope here.

## 1. Architecture

| Component | Platform |
|---|---|
| Backend API + WebSocket | Render Web Service (Docker) |
| Database | Neon PostgreSQL |
| Runtime database connection | Neon **pooled** connection |
| Migrations / admin connection | Neon **direct** connection |
| Frontend | Vercel (separate deployment) |
| Redis | Disabled on Render (single instance) |
| Market simulator | Render owns it in production |

The backend serves both HTTP and WebSocket traffic on the same Render port:

- HTTP: `https://<service>.onrender.com`
- WebSocket: `wss://<service>.onrender.com/ws`
- Health: `https://<service>.onrender.com/api/health`

## 2. Prerequisites

- The backend code is in GitHub.
- The Neon database already contains the migrated data.
- A Render account.
- No local Docker installation is required. Render builds `backend/Dockerfile` remotely.
- Do **not** run `prisma db seed`, `prisma migrate reset`, or `prisma db push` against Neon.

## 3. Create the Render Web Service

### Option A — Blueprint (`render.yaml`)

The repository includes a root `render.yaml` for the backend only.

1. Push the repository to GitHub after approval.
2. In Render, choose **New → Blueprint**.
3. Connect the repository.
4. Render reads `render.yaml`.
5. Enter the prompted secret values (`DATABASE_URL`, `DIRECT_URL`, `FRONTEND_URL`).
6. Create the service.

Auto-deploy is disabled (`autoDeployTrigger: "off"`), so a GitHub push will not deploy automatically. Trigger deploys manually.

### Option B — Manual Web Service

In the Render dashboard:

1. Choose **New → Web Service**.
2. Connect the GitHub repository.
3. Set **Runtime** to **Docker**.
4. Set **Root Directory** to `backend`.
5. Set **Dockerfile Path** to `Dockerfile`.
6. Set **Docker Build Context Directory** to `.` (the `backend` root).
7. Select the **Free** plan.
8. Set **Health Check Path** to `/api/health`.
9. Disable auto-deploy if you want manual control.
10. Create the service.

If you leave **Root Directory** empty instead, use:

- Dockerfile Path: `backend/Dockerfile`
- Docker Build Context Directory: `backend`

Do not use both layouts at once.

## 4. Environment Variables

Enter these under the Render service's **Environment** tab.

| Variable | Required | Value / Notes |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `PORT` | No | Render injects this automatically. Do not add it manually. |
| `FRONTEND_URL` | Yes | Vercel production URL, e.g. `https://your-app.vercel.app` |
| `DATABASE_URL` | Yes | Neon **pooled** URL; secret |
| `DIRECT_URL` | Yes | Neon **direct** URL; secret |
| `JWT_SECRET` | Yes | Long random secret; secret |
| `JWT_EXPIRES_IN` | Yes | `7d` |
| `GMAIL_CLIENT_ID` | Yes | Google OAuth2 client ID for the sender account; secret |
| `GMAIL_CLIENT_SECRET` | Yes | Google OAuth2 client secret; secret |
| `GMAIL_REFRESH_TOKEN` | Yes | OAuth2 refresh token for the sender account; secret |
| `GMAIL_USER` | Yes | Sender Gmail address (must match the refresh token account) |
| `VERIFICATION_TOKEN_EXPIRY` | No | Defaults to `1h` |
| `APP_BASE_URL` | No | Public frontend URL for verification links; defaults to the first `FRONTEND_URL` |
| `DISABLE_REDIS` | Yes | `true` |
| `DISABLE_MARKET_SIMULATOR` | Yes | `false` on Render |
| `MARKET_TICK_INTERVAL_MS` | Yes | `15000` |
| `GOOGLE_CLIENT_ID` | Yes, for Google sign-in | Web application OAuth client ID; same value as Vercel's `NEXT_PUBLIC_GOOGLE_CLIENT_ID` |

If any of the four `GMAIL_*` variables is missing, the API still boots and
existing users can sign in, but new account registration is disabled with a
`503` until email delivery is configured.

Google sign-in also needs `NEXT_PUBLIC_GOOGLE_CLIENT_ID` on the Vercel
frontend (same Web OAuth client ID). Add the Vercel production origin to the
client's **Authorized JavaScript origins** and redeploy the frontend after
changing the value.

`FRONTEND_URL` may contain a comma-separated allowlist, for example:

```text
https://your-app.vercel.app,http://localhost:3000
```

Do not add a trailing slash.

### Database URLs

Use the Neon **Connect** dialog:

```text
DATABASE_URL = pooled connection
DIRECT_URL   = direct (unpooled) connection
```

- Pooled host contains `-pooler`.
- Direct host does **not** contain `-pooler`.
- Both must include `sslmode=require`.
- Add `pgbouncer=true` and a connection limit to the pooled URL:

```text
postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connection_limit=5
```

```text
postgresql://USER:PASSWORD@ep-xxxx.REGION.aws.neon.tech/neondb?sslmode=require
```

Prisma 6.19.3 is configured with:

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}
```

`url` is used for application queries; `directUrl` is used by Prisma migrations and administration. Do not use the pooled host for migrations.

### Generate a JWT secret

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

Do not reuse the local development secret in production.

### Variables you do not need

- `SEED_ADMIN_EMAIL`
- `SEED_ADMIN_PASSWORD`

The seed script is not run during deployment. The existing Neon data is already present.

## 5. Dockerfile

`backend/Dockerfile` is a multi-stage build:

1. `node:22-alpine` builder installs dependencies.
2. `prisma generate` creates the Prisma Client.
3. TypeScript is compiled to `dist`.
4. The runner contains only the built files, Prisma files, and dependencies.
5. Startup runs:

```text
prisma migrate deploy
```

followed by:

```text
node dist/server.js
```

Important properties:

- `prisma migrate deploy` is idempotent and applies only committed migrations already in `prisma/migrations`.
- `prisma db seed` is intentionally **removed** from startup.
- No database reset or `db push` is performed.
- No secrets are written into the Dockerfile or image.
- `.dockerignore` excludes `.env`, `.env.*`, `node_modules`, `dist`, logs, and tests.
- The server reads Render's `PORT` and binds to `0.0.0.0`.
- Render injects `PORT` (default `10000`). The Dockerfile's `EXPOSE 10000` is informational only.
- Prisma's OpenSSL/libc compatibility packages are installed for Alpine.

Render builds this image remotely. A local Docker installation is not needed.

`docker-compose.yml` is a separate self-contained local stack and still uses its own PostgreSQL and Redis containers. Render uses `backend/Dockerfile` and the Neon environment variables directly; it does not use `docker-compose.yml`.

## 6. Health Check

Configure Render's health check path as:

```text
/api/health
```

Test it after deployment:

```powershell
Invoke-RestMethod https://YOUR-SERVICE.onrender.com/api/health
```

Expected response:

```json
{
  "status": "ok",
  "service": "psx-simulator-backend",
  "database": "connected",
  "redis": "disconnected",
  "mode": "simulation"
}
```

`redis: "disconnected"` is expected because `DISABLE_REDIS=true` on Render.

A `503` response means the database health query failed. Check `DATABASE_URL`, Neon status, and Render logs.

The health endpoint does not require authentication.

## 7. WebSocket Testing

The WebSocket endpoint is:

```text
wss://YOUR-SERVICE.onrender.com/ws
```

Browser console test:

```js
const ws = new WebSocket("wss://YOUR-SERVICE.onrender.com/ws");

ws.onopen = () => {
  ws.send(JSON.stringify({ type: "ping" }));
};

ws.onmessage = (event) => {
  console.log(JSON.parse(event.data));
};
```

You should receive a `market:snapshot`, then a `pong` after the ping.

Using `wscat`:

```powershell
npx wscat -c wss://YOUR-SERVICE.onrender.com/ws
```

Authentication uses either:

- `wss://YOUR-SERVICE.onrender.com/ws?token=<JWT>`
- a message: `{"type":"auth","token":"<JWT>"}`

Render supports WebSockets on the same HTTPS port; no separate WebSocket service or port is required. Remember that Render Free may spin the service down and close idle WebSocket connections.

## 8. Simulator Ownership and Duplicate Prevention

Only one deployment should run the market simulator against Neon.

| Deployment | `DISABLE_MARKET_SIMULATOR` |
|---|---|
| Render (production owner) | `false` |
| Local backend after Render is live | `true` |

After the Render service is live:

1. Set `DISABLE_MARKET_SIMULATOR=true` in `backend/.env` locally.
2. Restart the local backend.

`MARKET_TICK_INTERVAL_MS` controls the tick interval. The minimum is `1000` ms. The application's built-in default is `3000` ms, but the recommended Render value is `15000` ms (15 seconds) to reduce database write load on the free instance.

### Render Free limitation

Render Free web services have 512 MB RAM / 0.1 CPU and spin down after 15 minutes without inbound HTTP or WebSocket traffic. If the simulator is the only activity, the service may sleep and the simulation will pause. Options:

- Keep an external health-check/keep-alive request running at a safe interval.
- Upgrade to an always-on paid instance for continuous simulation.
- Accept that simulation pauses while the free service is asleep.

## 9. Migrations and Seed Safety

Allowed:

```powershell
npx prisma migrate status
npx prisma migrate deploy
```

Not allowed against the existing Neon database:

```text
prisma migrate reset
prisma db push
prisma db seed
```

The Docker startup command runs only `prisma migrate deploy`. It does not reset or reseed.

If a migration fails:

1. Read the Render deploy log.
2. Do not run reset or push.
3. Fix the migration/code issue.
4. Redeploy.

The original database backup remains in the Git-ignored `migration-backups/` directory. Restore only with explicit approval.

## 10. Troubleshooting

| Symptom | Check |
|---|---|
| Docker build fails | Confirm Root Directory / Dockerfile Path / Build Context; confirm `backend/package-lock.json` exists |
| `npm ci` fails | Lockfile must match `backend/package.json`; do not delete the lockfile |
| Prisma build error | Dockerfile installs `openssl` and `libc6-compat`; keep them |
| App starts but health fails | Confirm `PORT` is provided by Render and the app binds `0.0.0.0` |
| `Missing required production environment variables` | Add `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `FRONTEND_URL` |
| Database connection fails | Use the pooled Neon URL for runtime; include `sslmode=require` and `pgbouncer=true` |
| Migrations fail | Use the direct Neon URL in `DIRECT_URL`; never use the `-pooler` host for migrations |
| CORS error in browser | `FRONTEND_URL` must exactly match the Vercel origin, without a trailing slash |
| WebSocket fails | Use `wss://`, path `/ws`, and confirm the service is awake |
| Health returns 503 | Neon is unavailable or `DATABASE_URL` is wrong |
| Users/stocks appear missing | Do not seed; verify the existing Neon database and `DATABASE_URL` |
| Service sleeps | Render Free inactivity; use keep-alive or a paid instance |
| Deploy is slow | First build installs dependencies and downloads Prisma engines; Neon cold start adds latency |

Use the Render **Logs** tab. Look for:

```text
[PSX Simulator API] Listening on 0.0.0.0:<PORT>
[PSX Simulator WS] WebSocket endpoint available at /ws
[PSX Redis] Disabled via DISABLE_REDIS
[PSX Market Simulator] Started simulated tick loop (15000ms)
```

## 11. Frontend Handoff (Later)

When the Vercel frontend is deployed:

- Set `NEXT_PUBLIC_API_URL` to `https://<service>.onrender.com`.
- Set `NEXT_PUBLIC_WS_URL` to `wss://<service>.onrender.com/ws`.
- Set Render's `FRONTEND_URL` to the Vercel production URL.
- If Vercel preview deployments must call the backend, add their origins to the comma-separated `FRONTEND_URL` value or use a stable preview domain.

## 12. Manual Render Dashboard Checklist

- [ ] Create the Docker Web Service.
- [ ] Set Root Directory to `backend` (or the equivalent Dockerfile paths).
- [ ] Select the Free plan.
- [ ] Set health check path to `/api/health`.
- [ ] Add the environment variables listed above.
- [ ] Confirm `DATABASE_URL` is the pooled Neon URL.
- [ ] Confirm `DIRECT_URL` is the direct Neon URL.
- [ ] Confirm `DISABLE_REDIS=true`.
- [ ] Confirm `DISABLE_MARKET_SIMULATOR=false` on Render.
- [ ] Confirm `MARKET_TICK_INTERVAL_MS=15000`.
- [ ] Deploy and wait for the live status.
- [ ] Open `/api/health` and confirm `status: "ok"`.
- [ ] Test the WebSocket endpoint.
- [ ] Test login and a read-only API response.
- [ ] Set `DISABLE_MARKET_SIMULATOR=true` locally and restart the local backend.
- [ ] After Vercel deployment, update `FRONTEND_URL` to the Vercel production URL.
- [ ] Keep auto-deploy disabled until you are ready.

## 13. Security Notes

- Never commit `backend/.env`, `.env.migration.local`, or `migration-backups/`.
- `render.yaml` contains no secrets; sensitive values use `sync: false`.
- Store `DATABASE_URL`, `DIRECT_URL`, and `JWT_SECRET` only in Render's environment settings and local `.env`.
- Rotate the Neon password or JWT secret if either is exposed.
- Keep the direct Neon URL out of frontend code.
- Use HTTPS/WSS only in production.

## 14. Rollback

- Use Render's deploy history to roll back to a previous successful deploy.
- Do not reset the Neon database to recover from an application error.
- If data recovery is ever required, restore from the verified backup in `migration-backups/` only after explicit approval.
