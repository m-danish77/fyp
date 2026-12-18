import { OrderStatus, PriceTimeframe, Prisma, Stock } from "@prisma/client";
import { env } from "../config/env";
import { round2 } from "../utils/currency";
import {
  getDayBucketUtc,
  getFifteenMinuteBucketUtc,
} from "../utils/dateBuckets";
import { buildSimulatedIndices } from "./marketData/indices";
import { prisma } from "../lib/prisma";
import { deleteCacheKeys } from "../lib/redis";
import { MARKET_OVERVIEW_CACHE_KEY, setCachedQuotes } from "./marketCache";
import { formatStockQuote, MarketIndexQuote, MarketQuote } from "./marketData";
import { broadcastLimitMatchEvents } from "./orderEventPublisher";
import { realtimeBus } from "./realtimeEvents";
import { formatTradeDto, matchOpenLimitOrdersForStock } from "./tradingEngine";

const MAX_TICK_MOVE_PCT = 0.0045; // +/- 0.45% per tick
const CIRCUIT_BREAKER_PCT = 0.075; // +/- 7.5% from previousClose (PSX-inspired)

function computeNextSimulatedPrice(
  stock: Stock,
  isNewTradingDay: boolean
): {
  nextPrice: number;
  nextHigh: number;
  nextLow: number;
  nextOpen: number;
  nextPrevClose: number;
  volumeDelta: bigint;
} {
  const current = Number(stock.currentPrice);
  const prevClose = isNewTradingDay ? current : Number(stock.previousClose);

  // Slight mean reversion toward previousClose combined with bounded random noise.
  const driftFromClose = prevClose > 0 ? (current - prevClose) / prevClose : 0;
  const meanReversion = -driftFromClose * 0.08;
  const randomShock = (Math.random() * 2 - 1) * MAX_TICK_MOVE_PCT;
  const rawNext = current * (1 + meanReversion + randomShock);

  const lowerBound = Math.max(1, round2(prevClose * (1 - CIRCUIT_BREAKER_PCT)));
  const upperBound = Math.max(
    lowerBound + 0.05,
    round2(prevClose * (1 + CIRCUIT_BREAKER_PCT))
  );
  const nextPrice = round2(
    Math.min(upperBound, Math.max(lowerBound, rawNext))
  );

  const nextHigh = isNewTradingDay
    ? Math.max(current, nextPrice)
    : Math.max(Number(stock.highPrice), nextPrice);
  const nextLow = isNewTradingDay
    ? Math.min(current, nextPrice)
    : Math.min(Number(stock.lowPrice), nextPrice);
  // The first tick of a session opens at the prior close (the price before
  // this tick), so the new candle's open is inside its own high/low range.
  const nextOpen = isNewTradingDay ? current : Number(stock.openPrice);
  const volumeDelta = BigInt(500 + Math.floor(Math.random() * 14500));

  return {
    nextPrice,
    nextHigh,
    nextLow,
    nextOpen,
    nextPrevClose: prevClose,
    volumeDelta,
  };
}

let isTickRunning = false;
let intervalHandle: NodeJS.Timeout | null = null;

/**
 * Advances simulated market prices by one tick, updates today's OHLC candles,
 * triggers matching for any crossed LIMIT orders, and emits real-time events.
 */
export async function runMarketSimulationTick(): Promise<{
  skipped?: boolean;
  reason?: string;
  updatedCount: number;
  matchedOrdersCount: number;
}> {
  if (isTickRunning) {
    return { skipped: true, reason: "TICK_IN_PROGRESS", updatedCount: 0, matchedOrdersCount: 0 };
  }

  isTickRunning = true;
  try {
    const setting = await prisma.marketSetting.findUnique({ where: { id: 1 } });
    if (setting && !setting.isMarketOpen) {
      return {
        skipped: true,
        reason: "MARKET_CLOSED",
        updatedCount: 0,
        matchedOrdersCount: 0,
      };
    }

    const stocks = await prisma.stock.findMany({
      where: { isActive: true, isSimulated: true },
      orderBy: { symbol: "asc" },
    });

    if (stocks.length === 0) {
      return { updatedCount: 0, matchedOrdersCount: 0 };
    }

    const now = new Date();
    const m15Bucket = getFifteenMinuteBucketUtc(now);
    const d1Bucket = getDayBucketUtc(now);
    const updatedQuotes: MarketQuote[] = [];
    const movedStockIds: string[] = [];
    const operations: Prisma.PrismaPromise<unknown>[] = [];

    // Load today's candles for every stock in one round trip instead of two
    // per stock. Neon latency makes per-row lookups very expensive.
    const existingCandles = await prisma.priceHistory.findMany({
      where: {
        stockId: { in: stocks.map((stock) => stock.id) },
        OR: [
          { timeframe: PriceTimeframe.D1, recordedAt: d1Bucket },
          { timeframe: PriceTimeframe.M15, recordedAt: m15Bucket },
        ],
      },
      select: {
        stockId: true,
        timeframe: true,
        high: true,
        low: true,
      },
    });

    const candleKey = (stockId: string, timeframe: PriceTimeframe) =>
      `${stockId}:${timeframe}`;
    const candleMap = new Map(
      existingCandles.map((candle) => [
        candleKey(candle.stockId, candle.timeframe),
        candle,
      ])
    );

    for (const stock of stocks) {
      const existingD1 = candleMap.get(
        candleKey(stock.id, PriceTimeframe.D1)
      );
      const existingM15 = candleMap.get(
        candleKey(stock.id, PriceTimeframe.M15)
      );

      const isNewTradingDay = !existingD1;
      const {
        nextPrice,
        nextHigh,
        nextLow,
        nextOpen,
        nextPrevClose,
        volumeDelta,
      } = computeNextSimulatedPrice(stock, isNewTradingDay);

      const nextVolume = isNewTradingDay
        ? volumeDelta
        : stock.volume + volumeDelta;

      // Mirror the database write locally so quotes can be built without
      // another read of the updated row.
      const updatedStock: Stock = {
        ...stock,
        currentPrice: new Prisma.Decimal(nextPrice),
        highPrice: new Prisma.Decimal(nextHigh),
        lowPrice: new Prisma.Decimal(nextLow),
        volume: nextVolume,
        updatedAt: now,
        ...(isNewTradingDay
          ? {
              previousClose: new Prisma.Decimal(nextPrevClose),
              openPrice: new Prisma.Decimal(nextOpen),
            }
          : {}),
      };

      operations.push(
        prisma.stock.update({
          where: { id: stock.id },
          data: {
            currentPrice: nextPrice,
            highPrice: nextHigh,
            lowPrice: nextLow,
            ...(isNewTradingDay
              ? {
                  previousClose: nextPrevClose,
                  openPrice: nextOpen,
                  volume: volumeDelta,
                }
              : {
                  volume: { increment: volumeDelta },
                }),
          },
        })
      );

      const m15High = existingM15
        ? Math.max(Number(existingM15.high), nextPrice)
        : Math.max(Number(stock.currentPrice), nextPrice);
      const m15Low = existingM15
        ? Math.min(Number(existingM15.low), nextPrice)
        : Math.min(Number(stock.currentPrice), nextPrice);

      // Keep intraday M15 and today's D1 candles aligned with live simulation.
      operations.push(
        prisma.priceHistory.upsert({
          where: {
            stockId_timeframe_recordedAt: {
              stockId: stock.id,
              timeframe: PriceTimeframe.M15,
              recordedAt: m15Bucket,
            },
          },
          update: {
            high: m15High,
            low: m15Low,
            close: nextPrice,
            volume: { increment: volumeDelta },
          },
          create: {
            stockId: stock.id,
            timeframe: PriceTimeframe.M15,
            open: Number(stock.currentPrice),
            high: m15High,
            low: m15Low,
            close: nextPrice,
            volume: volumeDelta,
            recordedAt: m15Bucket,
          },
        }),
        prisma.priceHistory.upsert({
          where: {
            stockId_timeframe_recordedAt: {
              stockId: stock.id,
              timeframe: PriceTimeframe.D1,
              recordedAt: d1Bucket,
            },
          },
          update: {
            high: nextHigh,
            low: nextLow,
            close: nextPrice,
            volume: nextVolume,
          },
          create: {
            stockId: stock.id,
            timeframe: PriceTimeframe.D1,
            open: nextOpen,
            high: nextHigh,
            low: nextLow,
            close: nextPrice,
            volume: nextVolume,
            recordedAt: d1Bucket,
          },
        })
      );

      updatedQuotes.push(formatStockQuote(updatedStock));
      movedStockIds.push(updatedStock.id);
    }

    // Send all tick writes in a single transaction so partial batches can never
    // commit stock updates without matching their candles/history.
    await prisma.$transaction(operations);

    // Evaluate open LIMIT orders for stocks that ticked and emit matched/rejected events.
    let matchedOrdersCount = 0;
    const allMatchedTrades: ReturnType<typeof formatTradeDto>[] = [];
    const allRejectedOrderIds: string[] = [];

    // One grouped query replaces a `count` per moved stock.
    const openLimitGroups = await prisma.order.groupBy({
      by: ["stockId"],
      where: {
        stockId: { in: movedStockIds },
        status: { in: [OrderStatus.OPEN, OrderStatus.PARTIAL] },
      },
      _count: { _all: true },
    });
    const stocksWithOpenLimits = new Set(
      openLimitGroups
        .filter((group) => group._count._all > 0)
        .map((group) => group.stockId)
    );

    const matchedStockIds = new Set<string>();
    for (const stockId of stocksWithOpenLimits) {
      const matchRes = await matchOpenLimitOrdersForStock(stockId);
      matchedOrdersCount += matchRes.matchedCount;
      if (matchRes.matchedCount > 0) {
        matchedStockIds.add(stockId);
      }
      allMatchedTrades.push(...matchRes.trades);
      allRejectedOrderIds.push(...matchRes.rejectedOrderIds);
    }

    // Re-sync volumes for any stocks whose resting limit orders just filled so
    // the Redis cache and WebSocket broadcast reflect the post-match volume.
    if (matchedStockIds.size > 0) {
      const refreshedStocks = await prisma.stock.findMany({
        where: { id: { in: Array.from(matchedStockIds) } },
      });
      const refreshedById = new Map(
        refreshedStocks.map((row) => [row.id, formatStockQuote(row)])
      );
      for (let i = 0; i < updatedQuotes.length; i++) {
        const refreshed = refreshedById.get(updatedQuotes[i]!.id);
        if (refreshed) {
          updatedQuotes[i] = refreshed;
        }
      }
    }

    const indices = buildSimulatedIndices(updatedQuotes);
    await Promise.all([
      setCachedQuotes(updatedQuotes),
      deleteCacheKeys([MARKET_OVERVIEW_CACHE_KEY]),
    ]);

    realtimeBus.emitMarketTicks({
      type: "market:ticks",
      marketStatus: "SIMULATED_OPEN",
      indices,
      quotes: updatedQuotes,
      timestamp: now.toISOString(),
    });

    // Notification fan-out must never block price-tick publication after the
    // tick's writes have already committed.
    if (allMatchedTrades.length > 0 || allRejectedOrderIds.length > 0) {
      try {
        await broadcastLimitMatchEvents(
          { trades: allMatchedTrades, rejectedOrderIds: allRejectedOrderIds },
          now.toISOString()
        );
      } catch (err) {
        console.error("[Market Simulator] Limit event broadcast failed:", err);
      }
    }

    return {
      updatedCount: updatedQuotes.length,
      matchedOrdersCount,
    };
  } finally {
    isTickRunning = false;
  }
}

export function startMarketSimulator(intervalMs: number = env.marketTickIntervalMs) {
  if (env.disableMarketSimulator || intervalHandle) {
    if (env.disableMarketSimulator) {
      console.log(
        "[PSX Market Simulator] Disabled via DISABLE_MARKET_SIMULATOR"
      );
    }
    return;
  }

  intervalHandle = setInterval(() => {
    void runMarketSimulationTick().catch((err) => {
      console.error("[Market Simulator Tick Error]", err);
    });
  }, intervalMs);

  console.log(
    `[PSX Market Simulator] Started simulated tick loop (${intervalMs}ms)`
  );
}

export function stopMarketSimulator() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
