import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { loginWithGoogle } from "../src/services/authService";
import { closeRedis, initRedis } from "../src/lib/redis";
import { runMarketSimulationTick } from "../src/services/marketSimulator";
import { realtimeBus } from "../src/services/realtimeEvents";
import { attachWebSocketServer } from "../src/ws/wsServer";

let httpServer: http.Server;
let wsServer: ReturnType<typeof attachWebSocketServer>;
let baseUrl = "";
let wsUrl = "";

const createdUserIds: string[] = [];
const createdStockIds: string[] = [];

async function apiJson<T = unknown>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<{ status: number; data: T }> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

/**
 * Requests a reset link and reads it back from the development console fallback
 * (Gmail is not configured in the test environment).
 */
async function captureResetLink(email: string): Promise<string> {
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(" "));
  };

  try {
    const res = await apiJson("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    assert.equal(res.status, 200);
  } finally {
    console.warn = originalWarn;
  }

  const line = warnings.find((entry) =>
    entry.includes("/reset-password?token=")
  );
  assert.ok(line, "reset link should be logged when email is not configured");

  const url = new URL(line.slice(line.indexOf("http")));
  const token = url.searchParams.get("token");
  assert.ok(token);

  return token;
}

describe("PSX Simulator Backend Integration Suite", () => {
  before(async () => {
    const redisReady = await initRedis();
    if (redisReady) {
      await realtimeBus.enableRedisPubSub();
    }
    const app = createApp();
    httpServer = http.createServer(app);
    wsServer = attachWebSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    wsUrl = `ws://127.0.0.1:${address.port}/ws`;
  });

  after(async () => {
    await prisma.marketSetting.upsert({
      where: { id: 1 },
      update: { isMarketOpen: true },
      create: { id: 1, isMarketOpen: true, mode: "SIMULATION" },
    });

    if (createdStockIds.length > 0) {
      await prisma.stock.deleteMany({
        where: { id: { in: createdStockIds } },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }

    await realtimeBus.disableRedisPubSub();
    await wsServer.close();
    await closeRedis();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("serves health check, auth, wallet concurrency, order book, trading, portfolio P&L, admin RBAC, and WebSocket ticks", async () => {
    const runId = Date.now();
    const traderAEmail = `test_a_${runId}@psxsim.local`;
    const traderBEmail = `test_b_${runId}@psxsim.local`;
    const testSymbol = `TS${String(runId).slice(-4)}`;

    // 1. Health check & Security Headers
    const rawHealth = await fetch(`${baseUrl}/api/health`);
    assert.equal(rawHealth.status, 200);
    assert.equal(rawHealth.headers.get("x-content-type-options"), "nosniff");
    assert.equal(rawHealth.headers.get("x-frame-options"), "DENY");
    assert.equal(rawHealth.headers.get("x-powered-by"), null);
    const healthData = (await rawHealth.json()) as { status: string; database: string };
    assert.equal(healthData.status, "ok");
    assert.equal(healthData.database, "connected");

    // 2. Auth guards & Registration
    const unauthMe = await apiJson("/api/auth/me");
    assert.equal(unauthMe.status, 401);

    const regA = await apiJson<{
      user: { id: string; role: string };
      account: { balance: number };
      verificationEmailSent: boolean;
    }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Test Trader A",
        email: traderAEmail,
        password: "Password123!",
      }),
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.data.user.role, "TRADER");
    assert.equal(regA.data.account.balance, 1000000);
    createdUserIds.push(regA.data.user.id);

    // Unverified accounts cannot sign in.
    const unverifiedLoginA = await apiJson<{ code?: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: traderAEmail,
        password: "Password123!",
      }),
    });
    assert.equal(unverifiedLoginA.status, 403);
    assert.equal(unverifiedLoginA.data.code, "EMAIL_NOT_VERIFIED");

    await prisma.user.update({
      where: { id: regA.data.user.id },
      data: { isVerified: true },
    });
    const loginA = await apiJson<{ token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: traderAEmail,
        password: "Password123!",
      }),
    });
    assert.equal(loginA.status, 200);
    const tokenA = loginA.data.token;

    // Password reset is unauthenticated and never reveals whether an email exists.
    const forgotUnknown = await apiJson<{ message: string }>(
      "/api/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email: `missing_${runId}@psxsim.local` }),
      }
    );
    assert.equal(forgotUnknown.status, 200);
    assert.match(forgotUnknown.data.message, /If an account exists/i);

    const badReset = await apiJson<{ code?: string }>(
      "/api/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({
          token: "not-a-real-token",
          password: "NewPassword123!",
        }),
      }
    );
    assert.equal(badReset.status, 400);
    assert.equal(badReset.data.code, "INVALID_PASSWORD_RESET_TOKEN");

    // In test/development, the reset link is logged instead of emailed.
    const resetTokenA = await captureResetLink(traderAEmail);
    const resetA = await apiJson<{ message: string }>(
      "/api/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({
          token: resetTokenA,
          password: "ResetPassword123!",
        }),
      }
    );
    assert.equal(resetA.status, 200);

    const oldPasswordLogin = await apiJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: traderAEmail,
        password: "Password123!",
      }),
    });
    assert.equal(oldPasswordLogin.status, 401);

    const newPasswordLogin = await apiJson<{ token: string }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({
          email: traderAEmail,
          password: "ResetPassword123!",
        }),
      }
    );
    assert.equal(newPasswordLogin.status, 200);

    const replayReset = await apiJson<{ code?: string }>(
      "/api/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({
          token: resetTokenA,
          password: "AnotherPassword123!",
        }),
      }
    );
    assert.equal(replayReset.status, 400);
    assert.equal(replayReset.data.code, "INVALID_PASSWORD_RESET_TOKEN");

    const expiredResetToken = await captureResetLink(traderAEmail);
    await prisma.passwordResetToken.updateMany({
      where: { userId: regA.data.user.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredReset = await apiJson<{ code?: string }>(
      "/api/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify({
          token: expiredResetToken,
          password: "ExpiredPassword123!",
        }),
      }
    );
    assert.equal(expiredReset.status, 400);
    assert.equal(expiredReset.data.code, "EXPIRED_PASSWORD_RESET_TOKEN");

    const stillResetPassword = await apiJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: traderAEmail,
        password: "ResetPassword123!",
      }),
    });
    assert.equal(stillResetPassword.status, 200);

    const dupReg = await apiJson("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Dup",
        email: traderAEmail,
        password: "Password123!",
      }),
    });
    assert.equal(dupReg.status, 409);

    // 3. Virtual Wallet & Concurrent Overdraft Protection
    const dep = await apiJson<{ account: { balance: number } }>(
      "/api/wallet/deposit",
      {
        method: "POST",
        token: tokenA,
        body: JSON.stringify({ amount: 50000 }),
      }
    );
    assert.equal(dep.status, 201);
    assert.equal(dep.data.account.balance, 1050000);

    const overdraft = await apiJson("/api/wallet/withdraw", {
      method: "POST",
      token: tokenA,
      body: JSON.stringify({ amount: 2000000 }),
    });
    assert.equal(overdraft.status, 400);

    const [w1, w2] = await Promise.all([
      apiJson("/api/wallet/withdraw", {
        method: "POST",
        token: tokenA,
        body: JSON.stringify({ amount: 700000 }),
      }),
      apiJson("/api/wallet/withdraw", {
        method: "POST",
        token: tokenA,
        body: JSON.stringify({ amount: 700000 }),
      }),
    ]);
    const withdrawStatuses = [w1.status, w2.status].sort();
    assert.deepEqual(withdrawStatuses, [201, 400]);

    // 4. Register Trader B for clean Trading + Portfolio math verification
    const regB = await apiJson<{
      user: { id: string };
      account: { balance: number };
    }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Test Trader B",
        email: traderBEmail,
        password: "Password123!",
      }),
    });
    assert.equal(regB.status, 201);
    createdUserIds.push(regB.data.user.id);
    await prisma.user.update({
      where: { id: regB.data.user.id },
      data: { isVerified: true },
    });
    const loginB = await apiJson<{ token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: traderBEmail,
        password: "Password123!",
      }),
    });
    assert.equal(loginB.status, 200);
    const tokenB = loginB.data.token;

    // 5. Ensure seeded OGDC & Order Book work
    const ogdcRes = await apiJson<{ stock: { symbol: string; price: number } }>(
      "/api/stocks/OGDC"
    );
    assert.equal(ogdcRes.status, 200);
    const ogdcPrice = ogdcRes.data.stock.price;

    // Place a resting LIMIT BUY well below market so it sits in the Order Book
    const lowLimitPrice = Math.max(1, Number((ogdcPrice * 0.5).toFixed(2)));
    const limitOrderRes = await apiJson<{ order: { id: string; status: string } }>(
      "/api/orders",
      {
        method: "POST",
        token: tokenB,
        body: JSON.stringify({
          symbol: "OGDC",
          side: "BUY",
          orderType: "LIMIT",
          quantity: 25,
          limitPrice: lowLimitPrice,
        }),
      }
    );
    assert.equal(limitOrderRes.status, 201);
    assert.equal(limitOrderRes.data.order.status, "OPEN");

    // Withdrawal must NOT consume cash reserved by the active LIMIT BUY order
    const reservedWithdrawAttempt = await apiJson<{ error: string }>(
      "/api/wallet/withdraw",
      {
        method: "POST",
        token: tokenB,
        body: JSON.stringify({ amount: 1000000 }),
      }
    );
    assert.equal(reservedWithdrawAttempt.status, 400);
    assert.match(reservedWithdrawAttempt.data.error, /reserved in open BUY orders/i);

    const walletSummaryB = await apiJson<{
      summary: { reservedCash: number; withdrawableBalance: number };
    }>("/api/wallet", { token: tokenB });
    assert.equal(walletSummaryB.status, 200);
    assert.ok(walletSummaryB.data.summary.reservedCash > 0);
    assert.ok(walletSummaryB.data.summary.withdrawableBalance < 1000000);

    const bookRes = await apiJson<{
      bids: Array<{ price: number; userOrdersCount: number }>;
      asks: Array<{ price: number }>;
      openLimitOrderCount: number;
    }>("/api/stocks/OGDC/order-book");
    assert.equal(bookRes.status, 200);
    assert.ok(bookRes.data.bids.length >= 5);
    assert.ok(bookRes.data.asks.length >= 5);
    assert.ok(bookRes.data.openLimitOrderCount >= 1);

    const cancelRes = await apiJson(`/api/orders/${limitOrderRes.data.order.id}`, {
      method: "DELETE",
      token: tokenB,
    });
    assert.equal(cancelRes.status, 200);

    // 6. Trading & Portfolio Calculations on a controlled Admin-created stock
    const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@psxsim.test";
    await prisma.user.updateMany({
      where: { email: adminEmail, isVerified: false },
      data: { isVerified: true },
    });
    const adminLogin = await apiJson<{ token: string; user: { role: string } }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({
          email: adminEmail,
          password: process.env.SEED_ADMIN_PASSWORD ?? "Admin@123456",
        }),
      }
    );
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, "ADMIN");
    const adminToken = adminLogin.data.token;

    // Non-admin RBAC enforcement
    const traderAdminCheck = await apiJson("/api/admin/overview", {
      token: tokenB,
    });
    assert.equal(traderAdminCheck.status, 403);

    // Admin creates isolated test stock
    const createStockRes = await apiJson<{
      stock: { id: string; symbol: string; price: number };
    }>("/api/admin/stocks", {
      method: "POST",
      token: adminToken,
      body: JSON.stringify({
        symbol: testSymbol,
        name: "Test Simulation Corp",
        sector: "Technology & Communication",
        currentPrice: 100.0,
        previousClose: 100.0,
      }),
    });
    assert.equal(createStockRes.status, 201);
    const testStockId = createStockRes.data.stock.id;
    createdStockIds.push(testStockId);

    // Trader B buys 100 shares @ 100.00 -> cash 990,000
    const buy1 = await apiJson<{
      order: { status: string };
      trade: { price: number; totalAmount: number };
    }>("/api/orders", {
      method: "POST",
      token: tokenB,
      body: JSON.stringify({
        symbol: testSymbol,
        side: "BUY",
        orderType: "MARKET",
        quantity: 100,
      }),
    });
    assert.equal(buy1.status, 201);
    assert.equal(buy1.data.order.status, "FILLED");
    assert.equal(buy1.data.trade.totalAmount, 10000);

    // Admin moves price to 120.00 -> avg price 100, unrealized P&L +2,000
    const priceMove = await apiJson<{ stock: { price: number } }>(
      `/api/admin/stocks/${testStockId}`,
      {
        method: "PATCH",
        token: adminToken,
        body: JSON.stringify({ currentPrice: 120.0 }),
      }
    );
    assert.equal(priceMove.status, 200);

    // Trader B buys 100 more shares @ 120.00 -> avg price = 110.00, 200 shares, cash = 978,000
    const buy2 = await apiJson("/api/orders", {
      method: "POST",
      token: tokenB,
      body: JSON.stringify({
        symbol: testSymbol,
        side: "BUY",
        orderType: "MARKET",
        quantity: 100,
      }),
    });
    assert.equal(buy2.status, 201);

    // Trader B sells 50 shares @ 120.00 -> realized P&L = (120 - 110) * 50 = +500
    // Remaining: 150 shares @ avg 110 (invested 16,500, value 18,000, unrealized +1,500), cash 984,000
    const sell1 = await apiJson("/api/orders", {
      method: "POST",
      token: tokenB,
      body: JSON.stringify({
        symbol: testSymbol,
        side: "SELL",
        orderType: "MARKET",
        quantity: 50,
      }),
    });
    assert.equal(sell1.status, 201);

    // Oversell blocked
    const oversell = await apiJson("/api/orders", {
      method: "POST",
      token: tokenB,
      body: JSON.stringify({
        symbol: testSymbol,
        side: "SELL",
        orderType: "MARKET",
        quantity: 500,
      }),
    });
    assert.equal(oversell.status, 400);

    const portfolio = await apiJson<{
      summary: {
        cashBalance: number;
        totalInvested: number;
        totalHoldingsValue: number;
        totalUnrealizedPnl: number;
        totalRealizedPnl: number;
        totalEquity: number;
      };
      holdings: Array<{ symbol: string; quantity: number; averagePrice: number }>;
    }>("/api/portfolio/summary", { token: tokenB });
    assert.equal(portfolio.status, 200);
    assert.equal(portfolio.data.summary.cashBalance, 984000);
    assert.equal(portfolio.data.summary.totalInvested, 16500);
    assert.equal(portfolio.data.summary.totalHoldingsValue, 18000);
    assert.equal(portfolio.data.summary.totalUnrealizedPnl, 1500);
    assert.equal(portfolio.data.summary.totalRealizedPnl, 500);
    assert.equal(portfolio.data.summary.totalEquity, 1002000);
    assert.equal(portfolio.data.holdings[0]?.quantity, 150);
    assert.equal(portfolio.data.holdings[0]?.averagePrice, 110);

    // 7. Admin Market Close / Open Guard & Resting Limit Order Auto-Match
    const restBuy = await apiJson<{ order: { id: string; status: string } }>(
      "/api/orders",
      {
        method: "POST",
        token: tokenB,
        body: JSON.stringify({
          symbol: testSymbol,
          side: "BUY",
          orderType: "LIMIT",
          quantity: 10,
          limitPrice: 115,
        }),
      }
    );
    assert.equal(restBuy.status, 201);
    assert.equal(restBuy.data.order.status, "OPEN");

    const closeMkt = await apiJson<{ isMarketOpen: boolean }>(
      "/api/admin/market-status",
      {
        method: "PATCH",
        token: adminToken,
        body: JSON.stringify({ isMarketOpen: false }),
      }
    );
    assert.equal(closeMkt.status, 200);
    assert.equal(closeMkt.data.isMarketOpen, false);

    const closedOrderAttempt = await apiJson("/api/orders", {
      method: "POST",
      token: tokenB,
      body: JSON.stringify({
        symbol: testSymbol,
        side: "BUY",
        orderType: "MARKET",
        quantity: 5,
      }),
    });
    assert.equal(closedOrderAttempt.status, 400);

    const openMkt = await apiJson<{ isMarketOpen: boolean }>(
      "/api/admin/market-status",
      {
        method: "PATCH",
        token: adminToken,
        body: JSON.stringify({ isMarketOpen: true }),
      }
    );
    assert.equal(openMkt.status, 200);
    assert.equal(openMkt.data.isMarketOpen, true);

    // Move price down to 114 so the resting 115 LIMIT BUY auto-matches
    const triggerMatch = await apiJson<{ matchedOrdersCount: number }>(
      `/api/admin/stocks/${testStockId}`,
      {
        method: "PATCH",
        token: adminToken,
        body: JSON.stringify({ currentPrice: 114.0 }),
      }
    );
    assert.equal(triggerMatch.status, 200);
    assert.equal(triggerMatch.data.matchedOrdersCount, 1);

    // Admin User Suspend & Self-Demote Guard
    const suspendA = await apiJson<{ user: { isActive: boolean } }>(
      `/api/admin/users/${regA.data.user.id}`,
      {
        method: "PATCH",
        token: adminToken,
        body: JSON.stringify({ isActive: false }),
      }
    );
    assert.equal(suspendA.status, 200);
    assert.equal(suspendA.data.user.isActive, false);

    const suspendedMe = await apiJson("/api/auth/me", { token: tokenA });
    assert.equal(suspendedMe.status, 401);

    const reactivateA = await apiJson(
      `/api/admin/users/${regA.data.user.id}`,
      {
        method: "PATCH",
        token: adminToken,
        body: JSON.stringify({ isActive: true }),
      }
    );
    assert.equal(reactivateA.status, 200);

    // Admin Orders / Trades / Transactions Audit Endpoints
    const [adminOverview, adminOrders, adminTrades, adminTxs] = await Promise.all([
      apiJson("/api/admin/overview", { token: adminToken }),
      apiJson("/api/admin/orders?limit=5", { token: adminToken }),
      apiJson("/api/admin/trades?limit=5", { token: adminToken }),
      apiJson("/api/admin/transactions?limit=5", { token: adminToken }),
    ]);
    assert.equal(adminOverview.status, 200);
    assert.equal(adminOrders.status, 200);
    assert.equal(adminTrades.status, 200);
    assert.equal(adminTxs.status, 200);

    // 8. WebSocket Snapshot + Simulated Tick Delivery
    const wsMessages: Array<{ type: string }> = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(tokenB)}`);
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error("Timed out waiting for WebSocket market:ticks"));
      }, 8000);

      let ticked = false;
      ws.on("message", (raw) => {
        const parsed = JSON.parse(String(raw)) as { type: string };
        wsMessages.push(parsed);

        if (parsed.type === "market:snapshot" && !ticked) {
          ticked = true;
          void runMarketSimulationTick();
        }
        if (parsed.type === "market:ticks") {
          clearTimeout(timeout);
          ws.close();
          resolve();
        }
      });

      ws.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert.ok(wsMessages.some((m) => m.type === "auth:ok"));
    assert.ok(wsMessages.some((m) => m.type === "market:snapshot"));
    assert.ok(wsMessages.some((m) => m.type === "market:ticks"));

    // 9. Rejected LIMIT Order WebSocket Notification (order:updated REJECTED + portfolio:updated)
    const preRejectStock = await apiJson<{ stock: { price: number } }>(
      `/api/stocks/${testSymbol}`
    );
    assert.equal(preRejectStock.status, 200);
    const restingLimitPrice = Number((preRejectStock.data.stock.price * 0.85).toFixed(2));
    const triggerRejectPrice = Number((restingLimitPrice - 1).toFixed(2));

    const restRejectOrder = await apiJson<{ order: { id: string; status: string } }>(
      "/api/orders",
      {
        method: "POST",
        token: tokenA,
        body: JSON.stringify({
          symbol: testSymbol,
          side: "BUY",
          orderType: "LIMIT",
          quantity: 10,
          limitPrice: restingLimitPrice,
        }),
      }
    );
    assert.equal(restRejectOrder.status, 201);
    assert.equal(restRejectOrder.data.order.status, "OPEN");

    const wsRejectMessages: Array<{
      type: string;
      order?: { id: string; status: string; rejectionReason?: string | null };
    }> = [];
    await new Promise<void>((resolve, reject) => {
      const wsA = new WebSocket(`${wsUrl}?token=${encodeURIComponent(tokenA)}`);
      const timeout = setTimeout(() => {
        wsA.close();
        reject(new Error("Timed out waiting for rejected order WS events"));
      }, 8000);

      let triggered = false;
      wsA.on("message", (raw) => {
        const parsed = JSON.parse(String(raw)) as {
          type: string;
          order?: { id: string; status: string; rejectionReason?: string | null };
        };
        wsRejectMessages.push(parsed);

        if (parsed.type === "auth:ok" && !triggered) {
          triggered = true;
          void (async () => {
            await prisma.account.update({
              where: { userId: regA.data.user.id },
              data: { balance: 1.0 },
            });
            await apiJson(`/api/admin/stocks/${testStockId}`, {
              method: "PATCH",
              token: adminToken,
              body: JSON.stringify({ currentPrice: triggerRejectPrice }),
            });
          })().catch(reject);
        }

        const hasRejectedOrder = wsRejectMessages.some(
          (m) =>
            m.type === "order:updated" &&
            m.order?.id === restRejectOrder.data.order.id &&
            m.order?.status === "REJECTED"
        );
        const hasPortfolio = wsRejectMessages.some(
          (m) => m.type === "portfolio:updated"
        );
        if (hasRejectedOrder && hasPortfolio) {
          clearTimeout(timeout);
          wsA.close();
          resolve();
        }
      });

      wsA.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert.ok(
      wsRejectMessages.some(
        (m) => m.type === "order:updated" && m.order?.status === "REJECTED"
      )
    );
    assert.ok(wsRejectMessages.some((m) => m.type === "portfolio:updated"));
  });

  it("links Google to an unverified password account without keeping its password", async () => {
    const runId = Date.now();
    const email = `google_${runId}@psxsim.local`;
    const originalPassword = "OriginalPassword123!";

    // Simulate a pre-registration made by someone else: the email matches a
    // Google account but the address was never verified.
    const reg = await apiJson<{ user: { id: string } }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Pre-registered Account",
        email,
        password: originalPassword,
      }),
    });
    assert.equal(reg.status, 201);
    createdUserIds.push(reg.data.user.id);

    const profile = {
      googleId: `google-${runId}`,
      email,
      fullName: "Google Owner",
      emailVerified: true,
    };

    const firstSignIn = await loginWithGoogle(profile);
    assert.equal(firstSignIn.user.id, reg.data.user.id);
    assert.equal(firstSignIn.user.email, email);
    assert.equal(firstSignIn.account?.balance, 1_000_000);
    assert.ok(firstSignIn.token.length > 0);

    const linkedUser = await prisma.user.findUniqueOrThrow({
      where: { id: reg.data.user.id },
      select: { googleId: true, isVerified: true },
    });
    assert.equal(linkedUser.googleId, profile.googleId);
    assert.equal(linkedUser.isVerified, true);

    // The password that existed before Google proved ownership must no longer
    // work, otherwise whoever pre-registered the address could take over.
    const stalePasswordLogin = await apiJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password: originalPassword }),
    });
    assert.equal(stalePasswordLogin.status, 401);

    // Repeated Google sign-ins are idempotent and do not create another user.
    const secondSignIn = await loginWithGoogle(profile);
    assert.equal(secondSignIn.user.id, reg.data.user.id);
  });
});
