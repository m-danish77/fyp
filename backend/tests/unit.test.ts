import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OrderSide, OrderType, Prisma, Stock, UserRole } from "@prisma/client";
import { formatStockQuote, HISTORY_RANGE_CONFIG } from "../src/services/marketData";
import { buildSyntheticHistory } from "../src/services/marketData";
import type { HistoryRange, MarketQuote } from "../src/services/marketData";
import { buildSimulatedIndices } from "../src/services/marketData/indices";
import { isOrderImmediatelyExecutable } from "../src/services/tradingEngine";
import { createRateLimiter } from "../src/middleware/rateLimit";
import { asyncHandler } from "../src/utils/asyncHandler";
import { AppError } from "../src/utils/errors";
import {
  signAccessToken,
  signEmailVerificationToken,
  verifyAccessToken,
  verifyEmailVerificationToken,
} from "../src/utils/jwt";
import { createOpaqueToken, hashOpaqueToken } from "../src/utils/tokens";
import { passwordSchema } from "../src/utils/passwordPolicy";
import {
  formatPkrValue,
  parsePositiveCurrencyAmount,
  round2,
} from "../src/utils/currency";
import { buildPagination, getPaginationBounds } from "../src/utils/pagination";
import {
  getDayBucketUtc,
  getFifteenMinuteBucketUtc,
} from "../src/utils/dateBuckets";

describe("Trading Engine Unit Tests", () => {
  it("always executes MARKET orders immediately regardless of side", () => {
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.MARKET, OrderSide.BUY, 238.4, null),
      true
    );
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.MARKET, OrderSide.SELL, 238.4, null),
      true
    );
  });

  it("evaluates LIMIT BUY executability against current market price", () => {
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.BUY, 240.0, 240.0),
      true
    );
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.BUY, 240.0, 245.0),
      true
    );
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.BUY, 240.0, 239.99),
      false
    );
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.BUY, 240.0, null),
      false
    );
  });

  it("evaluates LIMIT SELL executability against current market price", () => {
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.SELL, 240.0, 240.0),
      true
    );
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.SELL, 240.0, 235.0),
      true
    );
    assert.equal(
      isOrderImmediatelyExecutable(OrderType.LIMIT, OrderSide.SELL, 240.0, 240.01),
      false
    );
  });
});

describe("Market Data & Simulator Helpers", () => {
  it("formats Stock Decimal rows into accurate MarketQuote DTOs", () => {
    const fakeStock: Stock = {
      id: "stk_1",
      symbol: "OGDC",
      name: "Oil & Gas Development Co. Ltd.",
      sector: "Oil & Gas Exploration",
      currentPrice: new Prisma.Decimal("242.50"),
      previousClose: new Prisma.Decimal("238.00"),
      openPrice: new Prisma.Decimal("239.00"),
      highPrice: new Prisma.Decimal("243.00"),
      lowPrice: new Prisma.Decimal("237.50"),
      volume: 1250000n,
      isActive: true,
      isSimulated: true,
      createdAt: new Date("2026-12-10T00:00:00.000Z"),
      updatedAt: new Date("2026-12-10T00:00:00.000Z"),
    };

    const quote = formatStockQuote(fakeStock);
    assert.equal(quote.symbol, "OGDC");
    assert.equal(quote.price, 242.5);
    assert.equal(quote.change, 4.5);
    assert.equal(quote.changePercent, 1.89);
    assert.equal(quote.volume, 1250000);
  });

  it("builds simulated KSE indices without NaN even on empty or active quotes", () => {
    const emptyIndices = buildSimulatedIndices([]);
    assert.equal(emptyIndices.length, 2);
    assert.equal(emptyIndices[0]?.isSimulated, true);

    const activeIndices = buildSimulatedIndices([
      {
        id: "1",
        symbol: "OGDC",
        name: "OGDC",
        sector: "Energy",
        price: 210,
        previousClose: 200,
        open: 200,
        high: 212,
        low: 199,
        change: 10,
        changePercent: 5,
        volume: 1000,
        isActive: true,
        isSimulated: true,
        updatedAt: new Date().toISOString(),
      },
    ]);
    assert.equal(activeIndices.length, 2);
    assert.equal(activeIndices[0]?.changePercent, 5);
    assert.ok(Number.isFinite(activeIndices[0]?.value ?? NaN));
  });

  it("builds a complete synthetic candle series for every chart range", () => {
    const quote: MarketQuote = {
      id: "1",
      symbol: "OGDC",
      name: "OGDC",
      sector: "Energy",
      price: 238.56,
      previousClose: 236.7,
      open: 237.6,
      high: 239.2,
      low: 236.1,
      change: 1.86,
      changePercent: 0.79,
      volume: 1_250_000,
      isActive: true,
      isSimulated: true,
      updatedAt: new Date().toISOString(),
    };

    for (const range of Object.keys(HISTORY_RANGE_CONFIG) as HistoryRange[]) {
      const config = HISTORY_RANGE_CONFIG[range];
      const candles = buildSyntheticHistory(quote, range);

      assert.equal(candles.length, config.candleCount, range);
      assert.equal(candles.at(-1)?.close, quote.price, range);
      assert.equal(candles.at(-1)?.timeframe, config.timeframe, range);

      candles.forEach((candle, index) => {
        assert.ok(
          candle.high >= Math.max(candle.open, candle.close),
          `${range} high`
        );
        assert.ok(
          candle.low <= Math.min(candle.open, candle.close),
          `${range} low`
        );
        assert.ok(candle.low > 0 && candle.volume > 0, `${range} magnitude`);

        if (index > 0) {
          assert.equal(candle.open, candles[index - 1].close, range);
          assert.ok(
            new Date(candle.recordedAt).getTime() >
              new Date(candles[index - 1].recordedAt).getTime(),
            `${range} order`
          );
        }
      });
    }
  });
});

describe("Auth JWT & Error Utilities", () => {
  it("signs and verifies JWT tokens and rejects tampered tokens", () => {
    const token = signAccessToken({
      sub: "user_123",
      email: "trader@example.com",
      role: UserRole.TRADER,
    });

    const decoded = verifyAccessToken(token);
    assert.equal(decoded.sub, "user_123");
    assert.equal(decoded.email, "trader@example.com");
    assert.equal(decoded.role, UserRole.TRADER);

    assert.throws(() => verifyAccessToken(`${token}tampered`));
  });

  it("rejects verification tokens as access tokens and vice versa", () => {
    const accessToken = signAccessToken({
      sub: "user_123",
      email: "trader@example.com",
      role: UserRole.TRADER,
    });
    const verificationToken = signEmailVerificationToken("user_123");

    const payload = verifyEmailVerificationToken(verificationToken);
    assert.equal(payload.sub, "user_123");
    assert.equal(payload.type, "email_verification");

    assert.throws(() => verifyAccessToken(verificationToken));
    assert.throws(() => verifyEmailVerificationToken(accessToken));
  });

  it("creates opaque tokens and stores only their hash", () => {
    const firstToken = createOpaqueToken();
    const secondToken = createOpaqueToken();

    assert.notEqual(firstToken, secondToken);
    assert.ok(firstToken.length >= 40);
    assert.equal(hashOpaqueToken(firstToken), hashOpaqueToken(firstToken));
    assert.notEqual(hashOpaqueToken(firstToken), firstToken);
    assert.match(hashOpaqueToken(firstToken), /^[a-f0-9]{64}$/);
  });

  it("creates AppError with statusCode and optional code", () => {
    const err = new AppError(
      "Please verify your email before signing in.",
      403,
      "EMAIL_NOT_VERIFIED"
    );
    assert.equal(err.statusCode, 403);
    assert.equal(err.code, "EMAIL_NOT_VERIFIED");
    assert.equal(err.message, "Please verify your email before signing in.");
    assert.ok(err instanceof Error);
  });

  it("rate limits excessive requests with 429 and Retry-After header", () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 2,
      keyPrefix: "test-auth",
    });

    const headers: Record<string, string> = {};
    let statusCode = 200;
    let nextCalls = 0;

    const req = { ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" } } as never;
    const res = {
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
      status(code: number) {
        statusCode = code;
        return res;
      },
      json() {
        return res;
      },
    } as never;

    limiter(req, res, () => {
      nextCalls += 1;
    });
    limiter(req, res, () => {
      nextCalls += 1;
    });
    limiter(req, res, () => {
      nextCalls += 1;
    });

    assert.equal(nextCalls, 2);
    assert.equal(statusCode, 429);
    assert.ok(Number(headers["Retry-After"]) >= 1);
  });
});

describe("Express Async Handler", () => {
  it("forwards synchronous and asynchronous route errors to next()", async () => {
    const errors: unknown[] = [];
    const req = {} as never;
    const res = {} as never;
    const next = ((error?: unknown) => {
      errors.push(error);
    }) as never;

    asyncHandler(() => {
      throw new Error("sync failure");
    })(req, res, next);
    assert.equal((errors[0] as Error).message, "sync failure");

    asyncHandler(async () => {
      throw new Error("async failure");
    })(req, res, next);
    await new Promise<void>((resolve) => setImmediate(resolve));

    assert.equal(errors.length, 2);
    assert.equal((errors[1] as Error).message, "async failure");
  });
});

describe("Password Policy Unit Tests", () => {
  it("accepts passwords that satisfy every rule", () => {
    for (const password of ["Password123!", "Admin@123456", "Z9$shortish"]) {
      assert.equal(
        passwordSchema.safeParse(password).success,
        true,
        `expected "${password}" to be accepted`
      );
    }
  });

  it("rejects passwords that break each individual rule", () => {
    const cases: Array<{ password: string; expected: RegExp }> = [
      { password: "Ab1!", expected: /at least 8 characters/i },
      { password: "password1!", expected: /uppercase/i },
      { password: "Password!!", expected: /one number/i },
      { password: "Password12", expected: /special character/i },
    ];

    for (const { password, expected } of cases) {
      const result = passwordSchema.safeParse(password);
      assert.equal(result.success, false, `expected "${password}" to be rejected`);
      if (!result.success) {
        assert.match(result.error.issues[0]?.message ?? "", expected);
      }
    }
  });
});

describe("Currency, Pagination & Date Bucket Utilities", () => {
  it("validates positive PKR currency amounts and rejects excess decimals or bounds", () => {
    assert.equal(round2(10.005), 10.01);
    assert.equal(formatPkrValue(1250.5), "1,250.50");
    assert.equal(parsePositiveCurrencyAmount(250.45).toString(), "250.45");
    assert.throws(
      () => parsePositiveCurrencyAmount(0),
      (err: unknown) => err instanceof AppError && err.statusCode === 400
    );
    assert.throws(
      () => parsePositiveCurrencyAmount(10.123),
      (err: unknown) => err instanceof AppError && err.statusCode === 400
    );
    assert.throws(
      () => parsePositiveCurrencyAmount(500, { maxAmount: 100 }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400
    );
  });

  it("computes pagination offsets and metadata consistently", () => {
    assert.deepEqual(getPaginationBounds(3, 15), { skip: 30, take: 15 });
    assert.deepEqual(buildPagination(1, 20, 0), {
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 1,
    });
    assert.deepEqual(buildPagination(2, 15, 31), {
      page: 2,
      limit: 15,
      total: 31,
      totalPages: 3,
    });
  });

  it("aligns UTC day and 15-minute buckets accurately", () => {
    const sample = new Date("2026-12-18T14:23:45.678Z");
    assert.equal(
      getDayBucketUtc(sample).toISOString(),
      "2026-12-18T00:00:00.000Z"
    );
    assert.equal(
      getFifteenMinuteBucketUtc(sample).toISOString(),
      "2026-12-18T14:15:00.000Z"
    );
  });
});
