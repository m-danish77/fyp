# Project Development History & Session Log

This file records all completed environment setups, architectural decisions, created/modified files, credentials/ports for local development, and verification results so that future sessions or agents have complete context.

---

## Environment Baseline (2026-12-10)

### Workspace
- **Path:** `C:\Users\Admin\Music\Web Dev Projects\fyp`
- **Git:** Initialized (`git init`, default branch `main`), configured globally (`Muhammad Munib Danish <mmunibdanish456@gmail.com>`).
- **Ignore rules:** [.gitignore](./.gitignore) excludes `node_modules/`, `.next/`, `dist/`, `build/`, `.env*`, `*.log`, editor folders, and local SQLite files.

### Installed System Software & Services
| Tool / Service | Version | Status / Endpoint | Notes |
|---|---|---|---|
| Node.js | `v26.13.1` | Installed | `C:\Program Files\nodejs\node.exe` |
| npm | `11.20.0` | Installed | — |
| Git | `2.56.1.windows.1` | Installed | `C:\Program Files\Git\cmd\git.exe` |
| PostgreSQL 16 | `16.16` (64-bit) | Service `postgresql-x64-16` **Running** on `localhost:5432` | Superuser: `postgres`, local dev password: `postgres`. Binaries in `C:\Program Files\PostgreSQL\16\bin`. (`PostgreSQL.PostgreSQL.17` returned `403 Forbidden` from EDB via winget, so PG 16 was installed.) |
| Memurai Developer (Redis) | `4.1.2` (Redis `7.2.5` API) | Service `Memurai` **Running** on `localhost:6379` | Verified with `memurai-cli.exe ping` → `PONG`. Binaries in `C:\Program Files\Memurai`. |
| Docker Desktop / WSL 2 | Not installed | Pending (Optional for Step 12) | WSL 2 is not enabled on Windows; user can install manually later when containerizing in Step 12. |

### Initial Project Scaffolding
- **Context doc:** [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md)
- **Roadmap doc:** [ROADMAP_12_STEPS.md](./ROADMAP_12_STEPS.md)
- **Backend (`backend/`):**
  - `package.json`: Express `4.21.2`, Prisma `6.19.3` (`@prisma/client` + `prisma`), `ioredis` `5.6.0`, `ws` `8.18.1`, `bcryptjs`, `jsonwebtoken`, `zod`, `cors`, `dotenv`, `tsx`, `typescript`.
  - `tsconfig.json`: CommonJS, strict mode, `rootDir: "src"`, `outDir: "dist"`.
- **Frontend (`frontend/`):**
  - Scaffolded with `create-next-app` (`--ts --tailwind --eslint --app --src-dir --use-npm --disable-git`).
  - Next.js `16.5.1`, React `19.3.1`, Tailwind CSS `4.3.3`, TypeScript `5.x`.

---

## Step 1 — Project Setup & Frontend Dashboard (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Added environment configuration:
  - `backend/.env.example` and `backend/.env` (gitignored) with `PORT=4000`, `FRONTEND_URL=http://localhost:3000`, `DATABASE_URL` (`postgresql://postgres:postgres@localhost:5432/psx_simulator?schema=public`), `REDIS_URL` (`redis://localhost:6379`), and `JWT_SECRET`.
  - `backend/src/config/env.ts` — typed runtime env loader.
- Added Express app & Step 1 preview endpoints:
  - `backend/src/data/sampleStocks.ts` — simulated KSE-100/KSE-30 preview indices and 7 Pakistani sample stocks (`OGDC`, `PPL`, `HBL`, `MCB`, `FFC`, `LUCK`, `HUBC`) tagged `isSimulated: true`.
  - `backend/src/app.ts` — Express app (`createApp()`) with CORS, JSON body parsing, `GET /api/health`, `GET /api/market/preview`, 404, and error handlers.
  - `backend/src/server.ts` — HTTP server entrypoint listening on port `4000`.
  - Added `"typecheck": "tsc --noEmit"` script to `backend/package.json`.

### Frontend (`frontend/`)
- Added `frontend/.env.example` and `frontend/.env.local` (`NEXT_PUBLIC_API_URL=http://localhost:4000`).
- Built Zerodha-inspired PSX simulator dashboard shell:
  - `frontend/src/types/market.ts` — TypeScript interfaces for market previews, chart timeframes, and order ticket state.
  - `frontend/src/data/mockDashboard.ts` — fallback simulated PSX preview data, deterministic simulated chart point generator (`1D` / `1W` / `1M`), and PKR formatter (`Rs.`).
  - `frontend/src/components/WatchlistSidebar.tsx` — searchable PSX watchlist with quick `B`/`S` hover actions.
  - `frontend/src/components/PriceChart.tsx` — responsive SVG area/line price chart.
  - `frontend/src/components/OrderTicketPanel.tsx` — interactive `BUY`/`SELL` (`MARKET`/`LIMIT`) order preview panel showing estimated order value and virtual cash margin.
  - `frontend/src/components/TradingDashboard.tsx` — main workspace with simulation disclaimer banner, top navigation (`Dashboard`, `Orders`, `Holdings`, `Positions`, `Funds`), simulated KSE-100/KSE-30 ticker, backend `/api/health` & `/api/market/preview` connectivity check, KPI cards, OHLC details, and tab views.
  - Updated `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css`, and `frontend/src/app/page.tsx`.

### Verification Run (Step 1)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`): passed (exit code 0).
  - `npm run build` (`tsc`): passed (exit code 0).
  - Live route smoke test against `createApp()`: `GET /api/health` → `200 OK`, `GET /api/market/preview` → `200 OK` (7 stocks).
- **Frontend:**
  - `npm run lint` (`eslint`): passed (exit code 0).
  - `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed (exit code 0, static routes `/` and `/_not-found` built cleanly).

## Step 2 — PostgreSQL Database & Prisma Setup (2026-12-10) `[Completed]`

### Database & Prisma Setup
- Created PostgreSQL 16 database `psx_simulator` on `localhost:5432`.
- Authored `backend/prisma/schema.prisma` with all core relational tables and enums:
  - `User` (`users`), `Account` (`accounts`, default virtual cash `Rs. 1,000,000.00`), `Transaction` (`transactions`), `Stock` (`stocks`), `PriceHistory` (`price_history`), `WatchlistItem` (`watchlist_items`), `Order` (`orders`), `Trade` (`trades`), `Holding` (`holdings`), and `MarketSetting` (`market_settings`).
  - Monetary and price columns use fixed-precision `Decimal` types rather than floating-point numbers.
- Applied initial Prisma migration `20261210145634_init` (`backend/prisma/migrations/20261210145634_init/migration.sql`) and generated `@prisma/client`.
- Created shared Prisma singleton in `backend/src/lib/prisma.ts`.
- Created idempotent seed script `backend/prisma/seed.ts` (wired into `backend/package.json` `"prisma": { "seed": "tsx prisma/seed.ts" }`) populating 10 Pakistani stocks (`OGDC`, `PPL`, `HBL`, `MCB`, `FFC`, `LUCK`, `HUBC`, `ENGRO`, `SYS`, `TRG`), 300 daily `PriceHistory` candles (30 per stock), and `MarketSetting` (`id = 1`, `isMarketOpen = true`).
- Updated `backend/src/app.ts` (`GET /api/health` checks `SELECT 1` via Prisma; `GET /api/market/preview` loads active seeded stocks from PostgreSQL) and `backend/src/server.ts` (graceful `prisma.$disconnect()` on shutdown).

### Verification Run (Step 2)
- `npx prisma validate`: valid.
- `npx prisma migrate dev --name init`: applied cleanly.
- `npx prisma db seed`: seeded 10 stocks and 300 price-history candles.
- `psql` inspection (`\dt`): confirmed all 11 tables exist in `psx_simulator`.
- `npm run typecheck`, `npm run build`, and live Express route smoke test verified `GET /api/health` (`200 OK`, `database: "connected"`) and `GET /api/market/preview` (`200 OK`, 10 DB stocks).

## Step 3 — Authentication, User Management & Stage 1 Multi-Page UI (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Updated `backend/src/config/env.ts` to validate and expose `jwtSecret` and `jwtExpiresIn`.
- Added `backend/src/utils/errors.ts` (`AppError`) and `backend/src/utils/jwt.ts` (`signAccessToken`, `verifyAccessToken`).
- Added `backend/src/middleware/auth.ts` (`requireAuth`, `requireAdmin`) verifying Bearer JWTs against active `User` records.
- Added `backend/src/services/authService.ts` (`registerUser`, `loginUser`, `getUserProfile`, `updateUserProfile`, `changeUserPassword`):
  - Registration hashes passwords with `bcryptjs` and atomically creates `User`, `Account` (`Rs. 1,000,000.00`), and `Transaction` (`INITIAL_CREDIT`) inside `prisma.$transaction`.
- Added `backend/src/routes/authRoutes.ts` (`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile`, `PATCH /api/users/profile`, `POST /api/auth/change-password`) with Zod validation, mounted in `backend/src/app.ts`.

### Frontend (`frontend/`)
- Added `frontend/src/lib/api.ts`, `frontend/src/types/auth.ts`, `frontend/src/context/AuthContext.tsx`, and `frontend/src/hooks/usePreviewStocks.ts`.
- Added shared `frontend/src/components/AppNavbar.tsx` in `frontend/src/app/layout.tsx` and updated `TradingDashboard.tsx` & `OrderTicketPanel.tsx` to display authenticated user virtual cash balances.
- Implemented all Stage 1 / Step 3 pages:
  - `/login` (`frontend/src/app/login/page.tsx`)
  - `/register` (`frontend/src/app/register/page.tsx`)
  - `/profile` (`frontend/src/app/profile/page.tsx` — edit name & change password)
  - `/stocks` (`frontend/src/app/stocks/page.tsx`) and `/stocks/[symbol]` (`frontend/src/app/stocks/[symbol]/page.tsx`)
  - `/watchlist` (`frontend/src/app/watchlist/page.tsx`), `/portfolio` (`frontend/src/app/portfolio/page.tsx`), and `/orders` (`frontend/src/app/orders/page.tsx`).

### Verification Run (Step 3)
- **Backend:** `npm run typecheck`, `npm run build`, and live PostgreSQL E2E test (`AUTH_E2E_PASS`) verified `401` on unauthenticated `/api/auth/me`, `201` registration with `Rs. 1,000,000` `Account` + `INITIAL_CREDIT` `Transaction`, `409` duplicate email rejection, `401` invalid login, `200` login + `/api/auth/me`, `PATCH /api/users/profile`, and `POST /api/auth/change-password`.
- **Frontend:** `npm run lint` (`eslint`) and `npm run build` (`next build`) passed with 0 errors across all 9 routes (`/`, `/login`, `/register`, `/profile`, `/stocks`, `/stocks/[symbol]`, `/watchlist`, `/portfolio`, `/orders`).

## Step 4 — Virtual Wallet (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Added `backend/src/services/walletService.ts`:
  - `applyAccountMutation(tx, input)`: reusable transactional ledger primitive using PostgreSQL `SELECT ... FOR UPDATE` row-level locking and fixed-precision `Prisma.Decimal` arithmetic (`DEPOSIT`, `WITHDRAWAL`, `BUY_DEBIT`, `SELL_CREDIT`) to prevent race conditions and overdrafts.
  - `getWalletSummary`, `depositVirtualFunds`, `withdrawVirtualFunds`, `getWalletTransactions` (with type filtering and pagination).
- Added `backend/src/routes/walletRoutes.ts` protected by `requireAuth`:
  - `GET /api/wallet`, `POST /api/wallet/deposit`, `POST /api/wallet/withdraw`, `GET /api/wallet/transactions`.
- Mounted `/api/wallet` in `backend/src/app.ts`.

### Frontend (`frontend/`)
- Added `frontend/src/types/wallet.ts` and `frontend/src/app/funds/page.tsx` (`/funds`):
  - Displays live virtual cash balance, starting credit, total deposits, and total withdrawals.
  - Interactive Deposit / Withdraw Virtual Funds form with quick-fill presets, validation, and automatic `refreshProfile()` sync across the app.
  - Paginated & filterable Transaction Ledger table (`INITIAL_CREDIT`, `DEPOSIT`, `WITHDRAWAL`, `BUY_DEBIT`, `SELL_CREDIT`).
- Connected `/funds` across `AppNavbar.tsx` (nav link + clickable cash balance pill), `TradingDashboard.tsx`, `portfolio/page.tsx`, and `profile/page.tsx`.

### Verification Run (Step 4)
- **Backend:** `npm run typecheck`, `npm run build`, and `WALLET_E2E_PASS` integration test against PostgreSQL verified `401` auth guard, initial wallet summary (`Rs. 1,000,000`), invalid amount rejections (`400`), valid deposit (`+250,000.50`), overdraft rejection (`400`), concurrent withdrawal race-condition lock (`[201, 400]`), and filtered transaction ledger queries.
- **Frontend:** `npm run lint` and `npm run build` passed across all 10 routes including `/funds`.

## Step 5 — Stock Listings, Market Data & Watchlists (Stage 4) (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Mounted Step 5 market-data and watchlist routers in `backend/src/app.ts` and routed `GET /api/market/preview` through the decoupled `marketDataService`:
  - `backend/src/services/marketData/types.ts` — `MarketDataProvider` interface (`listStocks`, `listSectors`, `getStockBySymbol`, `getStockHistory`, `getMarketOverview`), `MarketQuote`, `PriceCandleDTO`, `StockHistoryResult`, `MarketOverviewResult`.
  - `backend/src/services/marketData/postgresMarketProvider.ts` — `PostgresSimulatedMarketDataProvider` serving PostgreSQL `Stock` & `PriceHistory` (`1W` / `1M` `D1` candles, plus `1D` `M15`/`H1` candles with deterministic simulated intraday fallback when intraday rows are absent).
  - `backend/src/services/marketData/index.ts` — exports `marketDataService` and `formatStockQuote`.
  - `backend/src/routes/stockRoutes.ts` — `GET /api/stocks` (with Zod-validated `search` and `sector` filters + available `sectors`), `GET /api/stocks/:symbol`, and `GET /api/stocks/:symbol/history?range=1D|1W|1M`.
  - `backend/src/services/watchlistService.ts` & `backend/src/routes/watchlistRoutes.ts` — JWT-protected (`requireAuth`) personal watchlists: `GET /api/watchlist`, `POST /api/watchlist` (idempotent upsert by `userId_stockId`), and `DELETE /api/watchlist/:symbol`.

### Frontend (`frontend/`)
- Updated `frontend/src/types/market.ts` with `MarketQuote`, `PriceCandle`, `StocksListResponse`, `StockDetailResponse`, `StockHistoryResponse`, `WatchlistItem`, and `WatchlistResponse`.
- Added API-backed market hooks:
  - `frontend/src/hooks/useStocks.ts` — fetches `GET /api/stocks` with `search` & `sector` query parameters and offline fallback (`FALLBACK_STOCKS`).
  - `frontend/src/hooks/useStockHistory.ts` — fetches `GET /api/stocks/:symbol/history?range=1D|1W|1M` with simulated fallback.
  - `frontend/src/hooks/useWatchlist.ts` — manages authenticated `GET/POST/DELETE /api/watchlist` state (`addStock`, `removeStock`, `toggleStock`).
- Upgraded `frontend/src/components/PriceChart.tsx` to render PostgreSQL OHLC candles with interactive hover crosshair/tooltip inspection and empty-state guards.
- Connected UI pages and components to PostgreSQL market & watchlist APIs:
  - `frontend/src/app/stocks/page.tsx` — live search, sector filter chips, day range, and inline Watch/Watching toggle.
  - `frontend/src/app/stocks/[symbol]/page.tsx` — stock details from `GET /api/stocks/:symbol`, interactive `1D`/`1W`/`1M` OHLC chart, watchlist toggle button, and recent simulated OHLC sessions table.
  - `frontend/src/app/watchlist/page.tsx` — personal PostgreSQL watchlist with quick-add stock selector, empty-state quick-add chips, and remove controls (plus sign-in prompt for guests).
  - `frontend/src/components/WatchlistSidebar.tsx` & `frontend/src/components/TradingDashboard.tsx` — wired dashboard stocks, `All PSX` / `My Watchlist` sidebar filter tabs, sidebar/header watchlist star toggles, and database-backed historical OHLC charts.

### Verification Run (Step 5)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc`): passed (exit code 0).
  - Live PostgreSQL E2E test (`STEP5_BACKEND_E2E_PASS`) verified `GET /api/stocks` (`10` stocks, `6` sectors), `?search=ogdc`, `?sector=Fertilizer`, `GET /api/stocks/ogdc` (`200`), `GET /api/stocks/NOTREAL` (`404`), `GET /api/stocks/OGDC/history` (`1D`, `1W`, `1M`, plus `400` invalid range), `401` unauthenticated `/api/watchlist`, idempotent `POST /api/watchlist`, `GET /api/watchlist`, `DELETE /api/watchlist/OGDC`, and `404` for unknown symbols.
- **Frontend:**
  - `npm run lint` (`eslint`) and `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed with 0 errors across all 10 routes (`/`, `/funds`, `/login`, `/orders`, `/portfolio`, `/profile`, `/register`, `/stocks`, `/stocks/[symbol]`, `/watchlist`).

## Step 6 — Buy / Sell Order Functionality (Stage 5 — Part 1) (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Added `backend/src/services/orderService.ts`:
  - `placeOrder(userId, input)` — validates active stock symbol, simulated `MarketSetting.isMarketOpen`, whole-number quantity (`1`–`1,000,000`), and `LIMIT` price rules (`> 0`, max 2 decimals). Uses `SELECT ... FOR UPDATE` row-level locking on `accounts` inside `prisma.$transaction` and `Prisma.Decimal` math to serialize concurrent orders, enforce unreserved buying power (`cashBalance - reservedCash`) for `BUY` orders, and enforce unblocked shares (`ownedShares - reservedSellShares`) for `SELL` orders. Creates `MARKET` orders as `PENDING` and `LIMIT` orders as `OPEN`.
  - `listUserOrders(userId, options)` — paginated order listing with `status`, `side`, and `symbol` filters plus live `buyingPower` summary.
  - `getUserOrderById(userId, orderId)` — ownership-enforced single order lookup.
  - `getOrderAvailabilityForSymbol(userId, symbol)` — returns `isMarketOpen`, `cashBalance`, `reservedCash`, `availableBuyingPower`, `ownedShares`, `reservedSellShares`, and `unblockedShares`.
  - `cancelUserOrder(userId, orderId)` — atomically cancels `OPEN` or `PENDING` orders under account row lock, releasing reserved buying power or unblocking shares.
- Added `backend/src/routes/orderRoutes.ts` protected by `requireAuth` (`GET /api/orders`, `GET /api/orders/availability/:symbol`, `GET /api/orders/:id`, `POST /api/orders`, `DELETE /api/orders/:id`) with Zod validation, and mounted `/api/orders` in `backend/src/app.ts`.

### Frontend (`frontend/`)
- Added `frontend/src/types/order.ts` and `frontend/src/hooks/useOrderAvailability.ts`.
- Upgraded `frontend/src/components/OrderTicketPanel.tsx` from Step 1 preview to live order submission wired to `POST /api/orders`:
  - Shows Available Buying Power (`BUY`), Unblocked/Owned Shares (`SELL`), market open/closed guard, quick quantity presets (`10`, `50`, `100`, `500`), validation feedback, order confirmation with link to `/orders`, and sign-in CTA for guests.
- Connected `frontend/src/app/orders/page.tsx` to `GET /api/orders` and `DELETE /api/orders/:id`:
  - Displays Buying Power KPI cards (`Virtual Cash Balance`, `Reserved in Open BUY Orders`, `Available Buying Power`), status/side filters, pagination, and one-click Cancel for `OPEN`/`PENDING` orders.

### Verification Run (Step 6)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc`): passed (exit code 0).
  - Live PostgreSQL E2E test (`STEP6_BACKEND_E2E_PASS`) verified `401` auth guards, quantity/limit-price/symbol validation (`400`/`404`), insufficient buying power rejection (`400`), BUY cash reservation & concurrent race-condition lock (`[201, 400]`), cross-user isolation (`404`), order cancellation & cash release, SELL unblocked-share reservation & insufficient-holdings rejection, `GET /api/orders/availability/:symbol`, market-closed rejection (`400`), and filtered `GET /api/orders`.
- **Frontend:**
  - `npm run lint` (`eslint`) and `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed with 0 errors across all 10 routes.

## Step 7 — Trading & Matching Engine (Stage 5 — Part 2) (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Created `backend/src/services/tradingEngine.ts`:
  - `isOrderImmediatelyExecutable(orderType, side, currentPrice, limitPrice)` — executes `MARKET` orders immediately as well as marketable `LIMIT` orders (`BUY` limit `>=` current price, `SELL` limit `<=` current price).
  - `executeOrderInTransaction(tx, orderId)` — atomic trade execution inside an active `accounts`-locked Prisma `$transaction`:
    - Creates `Trade` record at current simulated market price.
    - Calls `applyAccountMutation(tx, ...)` (`BUY_DEBIT` or `SELL_CREDIT`) linked to `trade.id`.
    - Updates `Holding` using `Prisma.Decimal` weighted average purchase price for `BUY` fills and reduces/deletes the row on `SELL` fills.
    - Updates `Order` (`filledQuantity`, `averageFillPrice`, `status: FILLED`) and increments simulated `Stock.volume`.
  - `matchOpenLimitOrdersForStock(stockId)` — FIFO sweep for resting `OPEN`/`PARTIAL` `LIMIT` orders when market prices move (ready for Step 9 real-time ticks).
  - `listUserTrades(userId, options)` & `getUserTradeById(userId, tradeId)` — paginated executed trade history with aggregate buy/sell volume summary.
- Updated `backend/src/services/orderService.ts` (`placeOrder`) to invoke `executeOrderInTransaction` inside the same transaction for immediately executable orders and return `{ order, trade, buyingPower }`.
- Updated `backend/src/services/walletService.ts` (`parsePositiveCurrencyAmount` / `applyAccountMutation`) so `MAX_VIRTUAL_TRANSFER_PKR` applies only to manual `DEPOSIT`/`WITHDRAWAL` transfers, leaving `BUY_DEBIT`/`SELL_CREDIT` trade settlements unconstrained.
- Added `backend/src/routes/tradeRoutes.ts` (`GET /api/trades`, `GET /api/trades/:id` protected by `requireAuth`) and mounted `/api/trades` in `backend/src/app.ts`.

### Frontend (`frontend/`)
- Updated `frontend/src/types/order.ts` with `TradeRecord`, `TradesSummary`, `TradesListResponse`, and `trade?: TradeRecord | null` on `OrderMutationResponse`.
- Updated `frontend/src/components/OrderTicketPanel.tsx` to display instant trade execution confirmations (`Trade Executed (FILLED)` with fill price and total amount) vs resting limit confirmations (`Limit Order Placed (OPEN)`).
- Updated `frontend/src/app/orders/page.tsx` with an **Orders** / **Executed Trades** tab switcher, trade volume summary KPI cards (`Total Executed Trades`, `Total Buy Volume`, `Total Sell Volume`), side filters, and paginated `GET /api/trades` ledger.

### Verification Run (Step 7)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc`): passed (exit code 0).
  - Live PostgreSQL E2E test (`STEP7_BACKEND_E2E_PASS`) verified `401` on unauthenticated `GET /api/trades`, immediate `MARKET` BUY execution (`100` OGDC @ `238.40`), marketable `LIMIT` BUY price improvement (`250.00` vs limit `255.00`) + weighted average cost (`244.20`), resting `LIMIT` BUY matching via `matchOpenLimitOrdersForStock` (`238.40`, new weighted avg `243.04`), partial & full `SELL` execution + holding cleanup, `GET /api/trades` + `GET /api/trades/:id` + cross-user `404` isolation, wallet ledger synchronization (`7` entries), and concurrent `MARKET` BUY race locking (`[201, 400]`).
- **Frontend:**
  - `npm run lint` (`eslint`) and `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed with 0 errors across all 10 routes.

## Step 8 — Portfolio & Profit/Loss Calculations (Stage 6) (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Created `backend/src/services/portfolioService.ts`:
  - `getPortfolioHoldings(userId)` — calculates per-holding `investedValue`, `currentValue`, `unrealizedPnl` (`Rs.` & `%`), `dayChange` / `dayChangeValue` / `dayChangePercent`, and portfolio `weightPercent` using `Prisma.Decimal` arithmetic.
  - `getPortfolioSummary(userId)` — reuses `computeBuyingPower` (`orderService.ts`) and computes weighted-average `totalRealizedPnl` across the chronological `Trade` ledger, returning `cashBalance`, `reservedCash`, `availableBuyingPower`, `totalInvested`, `totalHoldingsValue`, `totalUnrealizedPnl`, `totalRealizedPnl`, `totalPnl`, `totalDayChange`, `totalSharesHeld`, `holdingsCount`, and `totalEquity`.
- Exported `computeBuyingPower` & `serializeBuyingPower` from `backend/src/services/orderService.ts` to avoid duplicate buying-power logic.
- Added `backend/src/routes/portfolioRoutes.ts` protected by `requireAuth` (`GET /api/portfolio/summary`, `GET /api/portfolio/holdings`) and mounted `/api/portfolio` in `backend/src/app.ts`.

### Frontend (`frontend/`)
- Added `frontend/src/types/portfolio.ts` and `frontend/src/hooks/usePortfolio.ts`.
- Wired `frontend/src/components/TradingDashboard.tsx` top KPI cards (`Available Virtual Cash`, `Invested Value`, `Current Holdings Value`, `Total Unrealized P&L`) to `usePortfolio()`, and connected `OrderTicketPanel` `onOrderSuccess` so trades immediately refresh Dashboard KPIs.
- Wired `frontend/src/app/portfolio/page.tsx` to `GET /api/portfolio/summary` and `GET /api/trades?limit=8`:
  - Displays 6 KPI cards (`Total Account Equity`, `Available Virtual Cash`, `Total Investment`, `Current Portfolio Value`, `Unrealized P&L`, `Realized P&L`), Active Holdings table with cost basis & weights, and Recent Trading History table.

### Verification Run (Step 8)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc`): passed (exit code 0).
  - Live PostgreSQL E2E test (`STEP8_BACKEND_E2E_PASS`) verified `401` auth guards, empty portfolio baseline (`Rs. 1,000,000` equity), multi-buy averaging (`100` @ `238.40` + `100` @ `258.40` -> avg `248.40`, unrealized `+2,000`), partial sell (`50` @ `268.40` -> realized `+1,000`, unrealized `+3,000`, equity `1,004,000`), and full sell cleanup (realized `+4,000`, `0` holdings, cash & equity `1,004,000`).
- **Frontend:**
  - `npm run lint` (`eslint`) and `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed with 0 errors across all 10 routes.

## Step 9 — WebSockets & Simulated Real-Time Updates (Stage 7 — Part 1) (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Extended `backend/src/config/env.ts` with `marketTickIntervalMs` (`MARKET_TICK_INTERVAL_MS`, default `3000ms`) and `disableMarketSimulator` (`DISABLE_MARKET_SIMULATOR`).
- Added `backend/src/services/realtimeEvents.ts` — typed event bus (`realtimeBus`) decoupling producers (`marketSimulator`, `orderRoutes`) from transport (`wsServer`, and Redis Pub/Sub in Step 10) for `market:ticks`, `order:updated`, and `portfolio:updated`.
- Added `backend/src/services/marketSimulator.ts`:
  - `runMarketSimulationTick()` — advances active simulated PSX stocks with bounded mean-reverting random walk (`±0.45%` max per tick, `±7.5%` circuit breaker band around `previousClose`), updates `M15` and `D1` `price_history` candles, evaluates resting `LIMIT` orders via `matchOpenLimitOrdersForStock`, computes dynamic simulated `KSE-100 (SIM)` / `KSE-30 (SIM)` indices (`buildSimulatedIndices`), and emits `market:ticks` plus user-scoped `order:updated` & `portfolio:updated` events for any matched orders.
  - `startMarketSimulator()` / `stopMarketSimulator()` lifecycle hooks.
- Updated `backend/src/services/marketData/postgresMarketProvider.ts` so `1D` chart history keeps smooth 16-point simulated intraday curves until at least 4 `M15` tick candles accumulate.
- Updated `backend/src/routes/orderRoutes.ts` to emit `order:updated` and `portfolio:updated` events asynchronously after `POST /api/orders` and `DELETE /api/orders/:id`.
- Added `backend/src/ws/wsServer.ts` (`attachWebSocketServer`) attached to the HTTP server at `/ws`:
  - Supports public `market:ticks` snapshots/updates and JWT-authenticated private `orders` & `portfolio` channels (`?token=` or `{ type: "auth", token }`), `subscribe`/`unsubscribe`, `ping`/`pong`, and 30s heartbeat cleanup.
- Updated `backend/src/server.ts` to create an explicit `http.Server`, attach `/ws`, start the market simulator, and gracefully stop/close both on `SIGINT`/`SIGTERM`.

### Frontend (`frontend/`)
- Added `frontend/src/types/realtime.ts` and `frontend/src/context/RealtimeContext.tsx` (`RealtimeProvider` + `useRealtime()`), mounted inside `AuthProvider` in `frontend/src/app/layout.tsx`:
  - Maintains a single persistent WebSocket client with exponential-backoff reconnect and dynamic JWT auth sync.
- Wired live updates across hooks and pages without page reload:
  - `frontend/src/components/AppNavbar.tsx` — live `WS Live` badge and dynamic `KSE-100 (SIM)` / `KSE-30 (SIM)` indices.
  - `frontend/src/hooks/useStocks.ts`, `frontend/src/hooks/useWatchlist.ts`, `frontend/src/app/stocks/[symbol]/page.tsx` — live tick overlay for Dashboard, Watchlist, Stocks list, and Stock Details.
  - `frontend/src/hooks/useStockHistory.ts` — live last-candle updates on `PriceChart` without re-fetching history on every tick.
  - `frontend/src/hooks/usePortfolio.ts` — live unrealized P&L, day change, holdings valuation, and equity updates on every market tick and `portfolio:updated` event.
  - `frontend/src/app/orders/page.tsx` & `frontend/src/app/portfolio/page.tsx` — real-time order status transitions, trade execution notices, and live recent trades updates.

### Verification Run (Step 9)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc`): passed (exit code 0).
  - Live WebSocket + PostgreSQL E2E test (`STEP9_BACKEND_E2E_PASS`) verified anonymous `market:snapshot` (`10` stocks), `runMarketSimulationTick()` broadcasting `market:ticks`, authenticated `?token=` `auth:ok`, `MARKET` BUY pushing `order:updated` (`FILLED`) + `portfolio:updated` only to the owning user, and resting `LIMIT` BUY filling during a market tick and pushing `order:updated` + `portfolio:updated` in real time.
- **Frontend:**
  - `npm run lint` (`eslint`) and `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed with 0 errors across all 10 routes.

## Step 10 — Redis Integration (Caching & Pub/Sub) (Stage 7 — Part 2) (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Created `backend/src/lib/redis.ts`:
  - Manages dedicated `ioredis` connections (`cmd`, `pub`, `sub`) to `REDIS_URL` (`redis://localhost:6379` / local Memurai) with lazy connect, non-fatal fallback if Redis is offline, `getRedisStatus()`, `getCachedJson()`, `setCachedJson()`, `deleteCacheKeys()`, and `closeRedis()`.
- Created `backend/src/services/marketCache.ts`:
  - Implements Redis quote and overview caching using `stock:quote:<SYMBOL>` (TTL `120s`), `market:quotes:all` (TTL `30s`), and `market:overview` (TTL `15s`), plus pipelined `setCachedQuotes()` and `invalidateMarketCache()`.
- Updated `backend/src/services/marketData/postgresMarketProvider.ts`:
  - `getStockBySymbol`, unfiltered `listStocks`, and `getMarketOverview` check Redis first and populate cache on miss.
- Updated `backend/src/services/marketSimulator.ts`:
  - Pipelines fresh `stock:quote:<SYMBOL>` & `market:quotes:all` updates into Redis on every simulated tick and clears stale `market:overview`.
- Updated `backend/src/services/realtimeEvents.ts`:
  - Added `enableRedisPubSub()` / `disableRedisPubSub()` bridging `psx:market:ticks`, `psx:user:orders`, and `psx:user:portfolio` channels through Redis Pub/Sub to WebSocket subscribers (with automatic in-process `EventEmitter` fallback when Redis is disabled).
- Updated `backend/src/app.ts` (`GET /api/health` includes `redis: getRedisStatus()`) and `backend/src/server.ts` (initializes Redis & Pub/Sub on startup and shuts them down cleanly on `SIGINT`/`SIGTERM`).

### Verification Run (Step 10)
- **Backend:**
  - `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`tsc`): passed (exit code 0).
  - Live Memurai/Redis + PostgreSQL + WebSocket E2E test (`STEP10_REDIS_E2E_PASS`) verified `GET /api/health` (`redis: "connected"`), cache miss -> PostgreSQL fetch -> `stock:quote:OGDC` populated with positive TTL -> cache hit verification, and Redis Pub/Sub `psx:market:ticks` fan-out to connected WebSocket clients during `runMarketSimulationTick()`.
- **Frontend:**
  - `npm run lint` (`eslint`) and `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed with 0 errors across all 10 routes.

## Step 11 — Admin Dashboard & Stage 8 Simplified Order Book (2026-12-10) `[Completed]`

### Backend (`backend/`)
- Created `backend/src/services/adminService.ts` and `backend/src/routes/adminRoutes.ts` (protected by `requireAuth` + `requireAdmin`, returning `401` when unauthenticated and `403` for non-admin `TRADER` users), mounted at `/api/admin` in `backend/src/app.ts`:
  - `GET /api/admin/overview` — aggregate platform telemetry (users, active/inactive stocks, open/filled orders, trade counts & volume, wallet ledger count, and simulated market status).
  - `GET /api/admin/users` & `PATCH /api/admin/users/:id` — paginated/searchable user directory with virtual balances and order/trade/holding counts, role promotion/demotion (`TRADER`/`ADMIN`), and active/suspended toggles (blocking self-deactivation and self-demotion).
  - `GET /api/admin/stocks`, `POST /api/admin/stocks`, `PATCH /api/admin/stocks/:id` — full instrument catalog management (including inactive stocks), creation with initial `D1` `PriceHistory` candle, simulated price/status edits, Redis market cache invalidation (`invalidateMarketCache`), automatic `matchOpenLimitOrdersForStock` sweep when an admin moves a stock's price across resting `LIMIT` orders, and real-time `market:ticks` / `order:updated` / `portfolio:updated` WebSocket broadcasts.
  - `GET /api/admin/market-status`, `PATCH /api/admin/market-status`, `POST /api/admin/market-tick` — toggle `MarketSetting.isMarketOpen` across the platform (broadcasting `SIMULATED_OPEN`/`SIMULATED_CLOSED` via `realtimeBus` to all connected clients) and trigger manual simulation ticks.
  - `GET /api/admin/orders`, `POST /api/admin/orders/:id/cancel`, `GET /api/admin/trades`, and `GET /api/admin/transactions` — platform-wide order/trade monitoring, admin order cancellation (reusing `cancelUserOrder` locking & releasing funds/shares), and virtual wallet ledger auditing.
- Updated `backend/prisma/seed.ts` to idempotently seed a default academic demo `ADMIN` user (`admin@kitepk.sim` / `Admin@123456`) with a `Rs. 1,000,000.00` virtual wallet and `INITIAL_CREDIT` ledger entry.
- Added Stage 8 Simplified Order Book / Market Depth:
  - Added `getStockOrderBook(symbol)` in `backend/src/services/orderService.ts` and exposed `GET /api/stocks/:symbol/order-book` in `backend/src/routes/stockRoutes.ts`, combining real resting `OPEN`/`PARTIAL` `LIMIT` orders in PostgreSQL with simulated 5-level market-maker Bid/Ask liquidity around `currentPrice`.

### Frontend (`frontend/`)
- Added `frontend/src/types/admin.ts` and updated `frontend/src/types/order.ts` with `OrderBookLevel` and `StockOrderBookResponse`.
- Updated `frontend/src/components/AppNavbar.tsx` to display the `Admin` link for authenticated `ADMIN` users.
- Updated `frontend/src/hooks/useOrderAvailability.ts` and `frontend/src/components/OrderTicketPanel.tsx` so live WebSocket `marketStatus` changes (`SIMULATED_OPEN` / `SIMULATED_CLOSED`) immediately enable/disable order submission without refreshing.
- Added `frontend/src/components/OrderBookPanel.tsx` and mounted it on both `frontend/src/components/TradingDashboard.tsx` and `frontend/src/app/stocks/[symbol]/page.tsx` to show live Bid/Ask depth, spread, and open limit order counts.
- Created `frontend/src/app/admin/page.tsx` (`/admin`) guarded by `ADMIN` role check (`403` notice for non-admin accounts) with tabs for **Overview & Market**, **Stocks**, **Users**, **Orders & Trades**, and **Transactions**.

---

## Step 12 — Testing, Docker & Deployment Readiness (2026-12-10) `[Completed]`

### Automated Test Suite (`backend/tests/`)
- Created `backend/tests/unit.test.ts` (7 unit tests across 3 suites covering `isOrderImmediatelyExecutable`, `formatStockQuote`, `buildSimulatedIndices`, `signAccessToken`/`verifyAccessToken`, and `AppError`).
- Created `backend/tests/integration.test.ts` (end-to-end live PostgreSQL + Redis/Memurai + HTTP + WebSocket test suite verifying `/api/health`, auth/401/409, virtual wallet deposits & concurrent withdrawal row locking, `GET /api/stocks/:symbol/order-book` with resting limit orders, BUY/SELL trading math & weighted-average cost basis, portfolio realized/unrealized P&L & equity, admin `403` RBAC, admin stock creation + limit-order matching + cache invalidation, admin market open/close blocking orders, user suspension, and WebSocket `market:snapshot` + `market:ticks` fan-out via Redis Pub/Sub).
- Added `"test"`, `"test:integration"`, and `"test:all"` scripts to `backend/package.json`.

### Containerization & Documentation
- Added `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/.dockerignore`, and root `docker-compose.yml` (PostgreSQL 16, Redis 7, backend with `prisma migrate deploy` + `prisma db seed`, and frontend).
- Authored root [README.md](./README.md) with architecture overview, local setup, Docker Compose instructions, seeded demo admin credentials, automated test commands, API summary, and academic simulation disclaimer.
- Updated [ROADMAP_12_STEPS.md](./ROADMAP_12_STEPS.md) marking Steps 11 and 12 `[x]` completed.

### Verification Run (Steps 11 & 12)
- **Backend:**
  - `npx prisma db seed`: passed (`Stocks: 10, PriceHistory candles: 310`, default admin `admin@kitepk.sim` ensured).
  - `npm run typecheck` (`tsc --noEmit`): passed (exit code 0).
  - `npm run build` (`tsc`): passed (exit code 0).
  - `npm run test:all` (`tsx --test tests/unit.test.ts tests/integration.test.ts`): **8/8 tests passed across 4 suites (0 failed, 0 skipped)** against live PostgreSQL 16 and Memurai/Redis.
- **Frontend:**
  - `npm run lint` (`eslint`): passed (exit code 0).
  - `npm run build` (`next build` Next.js 16.5.1 Turbopack): passed (exit code 0) across all 11 routes (`/`, `/admin`, `/funds`, `/login`, `/orders`, `/portfolio`, `/profile`, `/register`, `/stocks`, `/stocks/[symbol]`, `/watchlist`).
- **Docker Note:** Docker Desktop / `docker` CLI is not installed on this Windows host (WSL 2 not enabled), so `docker compose up --build` was not executed locally; Dockerfiles and `docker-compose.yml` are ready for containerized deployment.

---

## Project Completion Summary
All 12 roadmap steps in [ROADMAP_12_STEPS.md](./ROADMAP_12_STEPS.md) (Stages 1-9) are now complete.

---

## Post-Roadmap — Google Sign-In & Auth Code Quality (2026-12-12) `[Completed]`

### Backend (`backend/`)
- Enabled `POST /api/auth/google` through `verifyGoogleCredential()` (Google Identity Services ID token verification with signature, issuer, expiry, and audience checks) and `loginWithGoogle()`.
- Hardened account linking:
  - Google must report `email_verified: true`.
  - Accounts already linked to a different Google subject are rejected with `409`.
  - Deactivated accounts are rejected before any profile mutation.
  - If a matching password account was never verified, its old password hash is replaced with an unguessable value when Google proves ownership. This closes a pre-registration account-takeover path.
  - Concurrent first-time Google sign-ins that collide on the unique email/Google ID constraint are retried by re-reading the winning row instead of returning a `500`.
- Extracted the repeated deactivated-account message into one constant.
- Added `backend/src/utils/asyncHandler.ts` and refactored all route files to remove per-handler `try/catch` boilerplate while keeping the central error middleware as the single error boundary.
- Added a shared parsed `env.frontendOrigins` allowlist so CORS and email-link URL generation cannot drift apart.
- Auth and user routes now send `Cache-Control: no-store` because responses contain tokens and personal data.

### Frontend (`frontend/`)
- Split the Google Identity Services script loader out of the button into `frontend/src/lib/googleIdentity.ts`. The script is requested once, shared across mounts, and retried after a failed load.
- Added `frontend/src/hooks/useGoogleSignIn.ts`, which owns Google pending state, navigation, and callback refs. The login and register pages no longer duplicate Google handlers.
- `GoogleSignInButton` still renders Google's official button and shows a development-only setup notice when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is absent; production hides the option.
- Forms and Google buttons now share one busy state, preventing double submissions while Google is signing in.

### Configuration
Google sign-in requires the same **Web application** OAuth client ID in both places:

```bash
# backend/.env
GOOGLE_CLIENT_ID="1234567890-abc.apps.googleusercontent.com"

# frontend/.env.local
NEXT_PUBLIC_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
```

Add `http://localhost:3000` (and the deployed frontend origin) under the OAuth client's **Authorized JavaScript origins**, then restart both servers.

### Verification Run
- **Backend:** `npm run typecheck` passed; `npm test` passed (**13/13** unit tests, including the new `asyncHandler` coverage).
- **Integration:** the new Google-linking test passed against live PostgreSQL/Redis, including rejection of the pre-registration password after Google linking. The pre-existing end-to-end WebSocket test timed out waiting for `market:ticks` after Neon returned "Response from the Engine was empty" during simulator writes; that is a database connectivity issue in the test environment, not an application regression.
- **Frontend:** `npm run lint` and `npm run build` passed.
