# 12-Step Project Roadmap: Pakistani Stock Trading Simulator

This document defines the incremental 12-step build plan derived from [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md). Each step must be implemented, tested, and recorded in [PROJECT_HISTORY.md](./PROJECT_HISTORY.md) before moving to the next step.

**Status Legend:** `[x]` Completed | `[~]` In Progress | `[ ]` Pending

---

## Step 1 — Project Setup & Frontend Dashboard `[x]`

- **Goal:** Establish the repository structure (`backend/` and `frontend/`), environment configuration, Express health/preview server, and a Zerodha-inspired PSX simulator dashboard shell.
- **Backend Deliverables:**
  - `backend/src/config/env.ts`, `backend/src/app.ts`, `backend/src/server.ts`
  - `GET /api/health` and `GET /api/market/preview` (clearly labeled simulated data)
  - `.env.example` and local `.env`
- **Frontend Deliverables:**
  - Zerodha-inspired layout: top navbar with simulated KSE-100/KSE-30 header, left market watchlist sidebar (search + PSX symbols), main dashboard workspace (virtual wallet summary, selected stock OHLC + SVG price chart, interactive order ticket UI preview, backend connectivity indicator, and simulation disclaimer banner).
- **Verification:** `backend` TypeScript check passes; `frontend` production build & lint pass; `/api/health` responds `200 OK` and dashboard renders cleanly.

## Step 2 — PostgreSQL Database & Prisma Setup `[x]`

- **Goal:** Design the relational database schema and connect the backend to PostgreSQL 16 via Prisma ORM.
- **Deliverables:**
  - `backend/prisma/schema.prisma` covering `User`, `Wallet`, `WalletTransaction`, `Stock`, `PriceCandle` (or historical prices), `WatchlistItem`, `Order`, `Trade`, and `Holding`.
  - Initial Prisma migration applied to local PostgreSQL (`psx_simulator` database).
  - Seed script (`backend/prisma/seed.ts`) populating sample PSX stocks (OGDC, PPL, HBL, MCB, FFC, LUCK, HUBC, ENGRO, SYS, TRG) and initial price history.
  - Shared Prisma client singleton (`backend/src/lib/prisma.ts`).
- **Verification:** `npx prisma migrate dev` and seed script succeed; database tables inspected and verified.

## Step 3 — Authentication & User Management `[x]`

- **Goal:** Secure user registration, login, JWT authentication, and profile management.
- **Deliverables:**
  - Password hashing with `bcryptjs`, Zod input validation, JWT issuance & auth middleware (`requireAuth`, `requireAdmin`).
  - Endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/users/profile`.
  - Automatic creation of virtual wallet with **Rs. 1,000,000** starting balance upon registration (inside a Prisma transaction).
  - Frontend Login & Register pages/modals + auth state persistence.
- **Verification:** Register/login API tests, protected route rejection (`401`) when unauthenticated, and frontend auth flow verified.

## Step 4 — Virtual Wallet `[x]`

- **Goal:** Manage virtual cash balances, virtual deposits/withdrawals, and ledger transaction history.
- **Deliverables:**
  - Wallet service with atomic balance updates and `WalletTransaction` audit logs (`INITIAL_CREDIT`, `DEPOSIT`, `WITHDRAWAL`, `BUY_DEBIT`, `SELL_CREDIT`).
  - Endpoints: `GET /api/wallet`, `POST /api/wallet/deposit`, `POST /api/wallet/withdraw`, `GET /api/wallet/transactions`.
  - Frontend Funds page integrated with live wallet balance and ledger history.
- **Verification:** Positive/negative edge-case validation (e.g., preventing overdrafts) and atomic transaction checks pass.

## Step 5 — Stock Listings, Market Data & Watchlists `[x]`

- **Goal:** Serve PSX stock listings, search, stock details, OHLC/volume, historical charts, and user watchlists.
- **Deliverables:**
  - Decoupled `MarketDataService` interface supporting sample/historical data and the simulated market-data engine.
  - Endpoints: `GET /api/stocks`, `GET /api/stocks/:symbol`, `GET /api/stocks/:symbol/history`, `GET/POST/DELETE /api/watchlist`.
  - Frontend watchlist connected to database, stock search, and interactive historical chart.
- **Verification:** Search, symbol lookup, OHLC history, and user watchlist CRUD verified end-to-end.

## Step 6 — Buy / Sell Order Functionality `[x]`

- **Goal:** Accept, validate, and track BUY and SELL orders (`MARKET` and `LIMIT`) from authenticated users.
- **Deliverables:**
  - Order validation rules (valid stock, positive integer quantity, market status, sufficient virtual cash for BUY, sufficient unblocked shares for SELL).
  - Endpoints: `POST /api/orders`, `GET /api/orders`, `DELETE /api/orders/:id` (cancel open limit orders).
  - Frontend interactive Buy/Sell order modal/panel wired to the backend API.
- **Verification:** Valid/invalid order tests (insufficient funds, insufficient holdings, invalid quantity) verified.

## Step 7 — Trading & Matching Engine `[x]`

- **Goal:** Process and execute simulated trades with strict transactional consistency.
- **Deliverables:**
  - Simulated trading/matching engine (`backend/src/services/tradingEngine.ts`) executing `MARKET` orders at current simulated market price and matching/triggering `LIMIT` orders against market ticks / order book.
  - Atomic Prisma `$transaction` that updates `Order` status (`PENDING` → `FILLED` / `PARTIAL` / `REJECTED`), creates `Trade` records, adjusts `Wallet` + `WalletTransaction`, and updates `Holding` (weighted average purchase price).
  - Endpoints: `GET /api/trades`.
- **Verification:** End-to-end BUY and SELL execution verified against database balances, average price math, and trade logs.

## Step 8 — Portfolio & Profit/Loss Calculations `[x]`

- **Goal:** Real-time portfolio valuation, average cost basis, unrealized P&L, realized P&L, and total equity tracking.
- **Deliverables:**
  - Portfolio service calculating per-holding invested amount, market value, unrealized P&L (`Rs.` and `%`), day change, and total account equity.
  - Endpoints: `GET /api/portfolio/summary`, `GET /api/portfolio/holdings`.
  - Frontend Holdings, Positions, and Dashboard summary synced with real portfolio API data.
- **Verification:** Portfolio math verified after multi-buy averaging and partial/full sell trades.

## Step 9 — WebSockets & Simulated Real-Time Updates `[x]`

- **Goal:** Stream live simulated stock ticks, order status changes, and portfolio updates over WebSockets.
- **Deliverables:**
  - Simulated market-data tick generator updating prices/volumes realistically within configurable bounds.
  - WebSocket server (`ws`) attached to the backend HTTP server with channel subscriptions (`market:ticks`, user-authenticated `orders` & `portfolio` updates).
  - Frontend WebSocket client hook updating watchlist prices, charts, order statuses, and live P&L without page reload.
- **Verification:** Live price updates, real-time order status transitions, and live P&L updates verified in browser.

## Step 10 — Redis Integration (Caching & Pub/Sub) `[x]`

- **Goal:** Use Redis (Memurai locally) for low-latency price caching and Pub/Sub event broadcasting (plus optional BullMQ background order queue).
- **Deliverables:**
  - `ioredis` client for caching latest stock quotes (`stock:quote:<SYMBOL>`) and publishing/subscribing to market ticks and trade execution events.
  - Optional BullMQ queue for asynchronous limit-order evaluation.
- **Verification:** Cache hit/miss behavior and Redis Pub/Sub → WebSocket fan-out verified against running Memurai/Redis instance.

## Step 11 — Admin Dashboard `[x]`

- **Goal:** Provide administrative controls for users, stock instruments, market open/closed status, orders/trades, and transactions.
- **Deliverables:**
  - Role-based admin routes (`/api/admin/users`, `/api/admin/stocks`, `/api/admin/market-status`, `/api/admin/orders`, `/api/admin/transactions`).
  - Frontend `/admin` dashboard guarded by admin role check.
- **Verification:** Admin-only authorization enforcement (`403` for non-admin users) and admin management workflows verified.

## Step 12 — Testing, Docker & Deployment Readiness `[x]`

- **Goal:** Add automated test coverage, containerize the stack with Docker & Docker Compose, and finalize documentation.
- **Deliverables:**
  - Unit & integration tests for trading engine, wallet math, and auth/order endpoints.
  - `Dockerfile`s for `backend/` and `frontend/` plus root `docker-compose.yml` (PostgreSQL, Redis, backend, frontend).
  - Final `README.md` with setup, architecture, and academic disclaimer.
- **Verification:** All automated tests pass, production builds succeed, and Docker Compose config validates cleanly.

How to build the steps:-

1. Stage 1 — Create the website

   First create the basic website with these pages:
   - Login / Signup
   - Dashboard
   - Stocks
   - Stock details
   - Portfolio
   - Orders
   - Watchlist
   - Profile
     Initially, use fake/sample data. Focus on making the website look professional.

2. Stage 2 — Create the database

   Set up PostgreSQL and Prisma.

   Create tables for:
   - Users
   - Stocks
   - Accounts
   - Orders
   - Trades
   - Holdings
   - Watchlists
   - Transactions
   - Price history
     Now your website can save and retrieve actual information.

3. Stage 3 — Login and virtual wallet

   Users should be able to register, log in and receive Rs. 1,000,000 virtual balance.

   Build virtual deposit, withdrawal and transaction history features.

4. Stage 4 — Pakistani stock market

   Add Pakistani stock symbols and prices.

   Users should be able to search stocks, view charts and add stocks to their watchlists.

   Don't depend on live PSX data. Use permitted historical data or generate simulated prices. Pasted text(2).txt

5. Stage 5 — Buying and selling

   This is the most important part.

   For example, a user buys 100 OGDC shares at Rs. 200.

   Your backend must:
   - Check available balance.
   - Check the stock price and quantity.
   - Process the order.
   - Deduct virtual money.
   - Add shares to the user's holdings.
   - Save the trade.
     Also handle selling, insufficient balance and insufficient shares. Keep these updates in a database transaction so balances and holdings cannot become inconsistent.

6. Stage 6 — Portfolio and profit/loss

   Display:
   - Total investment
   - Current portfolio value
   - Available balance
   - Profit/loss
   - Number of shares owned
   - Trading history
     Make sure calculations update after trades.

7. Stage 7 — Real-time functionality

   Add WebSockets so prices and order statuses update without refreshing the page.

   Add Redis for caching and publishing updates if needed.

   Start this stage only after the basic trading system works.

8. Stage 8 — Advanced features

   Add a simplified order book and matching engine, optional limit orders, an admin dashboard and market controls.

   These features can make your FYP more impressive, but don't let them delay the basic system.

9. Stage 9 — Testing and deployment

   Test buying, selling, account balances, authentication, portfolio calculations and invalid orders.

   Deploy the completed website and prepare your presentation and documentation.
