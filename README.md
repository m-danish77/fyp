# PSX Simulator - Pakistani Stock Trading Simulator

An academic full-stack stock trading and portfolio management simulator modeled after the Pakistan Stock Exchange (PSX).

> **Academic Simulation Disclaimer:** This platform is an academic Final Year Project (FYP). It is **not** a real-money brokerage, **not** connected to PSX/NCCPL/CDC production systems, and does **not** redistribute live PSX market feeds. All accounts start with **Rs. 1,000,000.00** in virtual PKR, and all stock quotes/ticks are simulated.

---

## Core Features

- **Authentication & Virtual Accounts:** JWT authentication, bcrypt password hashing, user profile management, and automatic creation of a Rs. 1,000,000.00 virtual PKR wallet on signup.
- **Virtual Wallet & Ledger:** Atomic virtual deposits/withdrawals with PostgreSQL `SELECT ... FOR UPDATE` row-level locking and full audit ledger (`INITIAL_CREDIT`, `DEPOSIT`, `WITHDRAWAL`, `BUY_DEBIT`, `SELL_CREDIT`).
- **PSX-Inspired Market Data & Watchlists:** Searchable/filterable Pakistani equity catalog (`OGDC`, `PPL`, `HBL`, `MCB`, `FFC`, `LUCK`, `HUBC`, `ENGRO`, `SYS`, `TRG`), interactive `1D` / `1W` / `1M` OHLC charts, personal watchlists, and a simplified 6-level Bid/Ask **Order Book / Market Depth** view.
- **Trading & Matching Engine:** Supports `MARKET` and `LIMIT` `BUY`/`SELL` orders with buying-power reservation, unblocked-share checks, atomic trade execution inside database transactions, weighted-average cost basis updates, and automatic resting `LIMIT` order matching when simulated prices move.
- **Portfolio & P&L Analytics:** Real-time calculation of invested value, current holdings value, unrealized P&L (`Rs.` & `%`), realized P&L across the trade ledger, day change, and total account equity.
- **Real-Time WebSockets & Redis:** Simulated market tick generator (`±0.45%` per tick, `±7.5%` circuit-breaker band), Redis quote caching + Pub/Sub fan-out, and WebSocket streams (`/ws`) for live ticks, order updates, and portfolio refreshes without page reload.
- **Role-Based Admin Dashboard (`/admin`):** Manage simulated market open/closed status, trigger manual simulation ticks, add/edit/enable/disable stock instruments (with Redis cache invalidation), manage users (`TRADER` / `ADMIN`, suspend/activate), monitor/cancel orders, and audit trades & wallet transactions.
- **Light & Dark Themes:** A navbar sun/moon toggle with persistent preference (`localStorage`), OS-preference fallback, and no flash of the wrong theme on load.

---

## Architecture

```text
Next.js Frontend (App Router, Tailwind CSS, WebSocket Client)
        │  REST (HTTP) + WebSockets (/ws)
        ▼
Express.js Backend (TypeScript, Zod, JWT RBAC, Trading Engine, Market Simulator)
        ├──► PostgreSQL 16 (Prisma ORM, Decimal math, FOR UPDATE locks)
        └──► Redis / Memurai (Quote caching + Pub/Sub real-time fan-out)
```

---

## Local Development Setup (Without Docker)

### Prerequisites
- Node.js `20+` (verified on `v26.13.1`)
- PostgreSQL `16` running on `localhost:5432` (database `psx_simulator`)
- Redis `7+` or Memurai running on `localhost:6379`

### 1. Backend
```bash
cd backend
cp .env.example .env   # adjust DATABASE_URL / REDIS_URL / JWT_SECRET if needed
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev            # http://localhost:4000 (API + ws://localhost:4000/ws)
```

### 2. Frontend
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev            # http://localhost:3000
```

### Seeded Academic Demo Admin Account
- **Email:** `admin@psxsim.test`
- **Password:** `Admin@123456`
- **Role:** `ADMIN` (can access `/admin` as well as trade with a Rs. 1,000,000 virtual wallet)

Standard trader accounts can be registered directly at `/register` and automatically receive Rs. 1,000,000.00 in virtual PKR.

### Seeded Market Universe
`npx prisma db seed` loads **80 simulated PSX equities across 21 sectors** — banks, oil & gas, refinery, cement, fertilizer, power, textiles, automobiles, technology, pharmaceuticals, food, insurance, steel, and more. Seeding is non-destructive: re-running it adds any missing symbols without overwriting live simulated prices, volumes, or candles.

### Google Sign-In
The **Continue with Google** button is enabled on the login and registration pages. Google Identity Services returns an ID token, the backend verifies it, existing password accounts are linked by their verified Google email, and first-time Google users receive the same Rs. 1,000,000 virtual wallet. Google sign-in also marks the email as verified.

Account linking is deliberately conservative: Google must report the email as verified, and if the matching password account was never verified, its old password is discarded during linking. This prevents someone who pre-registered another person's email from keeping access after the real owner signs in with Google.

To enable it:

1. In [Google Cloud Console](https://console.cloud.google.com/), configure an OAuth consent screen (External) and add your test users if the app is still in testing mode.
2. Create **Credentials → OAuth client ID → Web application**. This is separate from the Gmail sender client, although an existing **Web application** client can be reused.
3. Add these under **Authorized JavaScript origins**:
   - `http://localhost:3000` for local development
   - Your production frontend origin, for example `https://your-app.vercel.app`
4. Put the same client ID in both env files:
   ```bash
   # backend/.env
   GOOGLE_CLIENT_ID="1234567890-abc.apps.googleusercontent.com"

   # frontend/.env.local
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   ```
5. Restart both servers. The backend reads `GOOGLE_CLIENT_ID` at boot, and Next.js embeds `NEXT_PUBLIC_GOOGLE_CLIENT_ID` at build time.

In production, set `GOOGLE_CLIENT_ID` on Render and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` on Vercel, then redeploy the frontend. If the public client ID is missing, development builds show a setup notice and production hides the Google option.

### Dark Mode
The navbar has a sun/moon toggle. The preference is stored in `localStorage` under `psx-theme`, defaults to the operating system's colour scheme, and is applied before first paint so there is no flash of the wrong theme. The palette is mapped once in `frontend/src/app/globals.css`, so pages and components added later inherit the theme automatically.

---

## Docker Compose Deployment

A full-stack `docker-compose.yml` is provided at the repository root (orchestrating `postgres`, `redis`, `backend`, and `frontend`):

```bash
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/api/health`
- WebSocket: `ws://localhost:4000/ws`

---

## Automated Verification

Run the backend unit and live PostgreSQL/Redis/WebSocket integration tests:

```bash
cd backend
npm run typecheck
npm run build
npm run test:all
```

Run frontend lint, tests, and production build:

```bash
cd frontend
npm run lint
npm test
npm run build
```

### Environment Variables
- **Backend (`backend/.env`):** `PORT`, `NODE_ENV`, `FRONTEND_URL`, `APP_BASE_URL`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_USER`, `VERIFICATION_TOKEN_EXPIRY`, `MARKET_TICK_INTERVAL_MS`, `DISABLE_MARKET_SIMULATOR`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (see [`backend/.env.example`](./backend/.env.example)).
- **Frontend (`frontend/.env.local`):** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` (see [`frontend/.env.example`](./frontend/.env.example)).

---

## Key API Endpoints

| Domain | Endpoints |
|---|---|
| Health & Overview | `GET /api/health`, `GET /api/market/preview` |
| Auth & Profile | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google`, `GET /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`, `PATCH /api/users/profile` |
| Virtual Wallet | `GET /api/wallet`, `POST /api/wallet/deposit`, `POST /api/wallet/withdraw`, `GET /api/wallet/transactions` |
| Stocks & Order Book | `GET /api/stocks`, `GET /api/stocks/:symbol`, `GET /api/stocks/:symbol/history`, `GET /api/stocks/:symbol/order-book` |
| Watchlist | `GET /api/watchlist`, `POST /api/watchlist`, `DELETE /api/watchlist/:symbol` |
| Orders & Trades | `GET /api/orders`, `GET /api/orders/availability/:symbol`, `POST /api/orders`, `DELETE /api/orders/:id`, `GET /api/trades` |
| Portfolio | `GET /api/portfolio/summary`, `GET /api/portfolio/holdings` |
| Admin (`ADMIN` only) | `GET /api/admin/overview`, `GET/PATCH /api/admin/users`, `GET/POST/PATCH /api/admin/stocks`, `GET/PATCH /api/admin/market-status`, `POST /api/admin/market-tick`, `GET /api/admin/orders`, `POST /api/admin/orders/:id/cancel`, `GET /api/admin/trades`, `GET /api/admin/transactions` |
