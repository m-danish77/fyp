import { PriceTimeframe, Stock } from "@prisma/client";
import { env } from "../config/env";
import { SAMPLE_INDICES } from "../data/sampleStocks";
import { prisma } from "../lib/prisma";
import { deleteCacheKeys } from "../lib/redis";
import { MARKET_OVERVIEW_CACHE_KEY, setCachedQuotes } from "./marketCache";
import { formatStockQuote, MarketIndexQuote, MarketQuote } from "./marketData";
import { broadcastLimitMatchEvents } from "./orderEventPublisher";
import { realtimeBus } from "./realtimeEvents";
import { formatTradeDto, matchOpenLimitOrdersForStock } from "./tradingEngine";

const MAX_TICK_MOVE_PCT = 0.0045; // +/- 0.45% per tick
const CIRCUIT_BREAKER_PCT = 0.075; // +/- 7.5% from previousClose (PSX-inspired)

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function getFifteenMinuteBucketUtc(date: Date): Date {
  const ms = 15 * 60 * 1000;
  return new Date(Math.floor(date.getTime() / ms) * ms);
}

function getDayBucketUtc(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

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
  const nextOpen = isNewTradingDay ? nextPrice : Number(stock.openPrice);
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

export function buildSimulatedIndices(quotes: MarketQuote[]): MarketIndexQuote[] {
  if (quotes.length === 0) {
    return SAMPLE_INDICES;
  }

  const avgPct =
    quotes.reduce((acc, q) => acc + q.changePercent, 0) / quotes.length;

  return SAMPLE_INDICES.map((baseIdx, idx) => {
    const baseClose = baseIdx.value - baseIdx.change;
    const multiplier = idx === 0 ? 1 : 1.08;
    const pct = round2(avgPct * multiplier);
    const value = round2(baseClose * (1 + pct / 100));
    const change = round2(value - baseClose);
    return {
      name: baseIdx.name,
      value,
      change,
      changePercent: pct,
      isSimulated: true,
    };
  });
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

    for (const stock of stocks) {
      const [existingD1, existingM15] = await Promise.all([
        prisma.priceHistory.findUnique({
          where: {
            stockId_timeframe_recordedAt: {
              stockId: stock.id,
              timeframe: PriceTimeframe.D1,
              recordedAt: d1Bucket,
            },
          },
          select: { id: true },
        }),
        prisma.priceHistory.findUnique({
          where: {
            stockId_timeframe_recordedAt: {
              stockId: stock.id,
              timeframe: PriceTimeframe.M15,
              recordedAt: m15Bucket,
            },
          },
          select: { high: true, low: true },
        }),
      ]);

      const isNewTradingDay = !existingD1;
      const {
        nextPrice,
        nextHigh,
        nextLow,
        nextOpen,
        nextPrevClose,
        volumeDelta,
      } = computeNextSimulatedPrice(stock, isNewTradingDay);

      const updated = await prisma.stock.update({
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
      });

      const m15High = existingM15
        ? Math.max(Number(existingM15.high), nextPrice)
        : Math.max(Number(stock.currentPrice), nextPrice);
      const m15Low = existingM15
        ? Math.min(Number(existingM15.low), nextPrice)
        : Math.min(Number(stock.currentPrice), nextPrice);

      // Keep intraday M15 and today's D1 candles aligned with live simulation.
      await Promise.all([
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
            volume: updated.volume,
          },
          create: {
            stockId: stock.id,
            timeframe: PriceTimeframe.D1,
            open: nextOpen,
            high: nextHigh,
            low: nextLow,
            close: nextPrice,
            volume: updated.volume,
            recordedAt: d1Bucket,
          },
        }),
      ]);

      updatedQuotes.push(formatStockQuote(updated));
      movedStockIds.push(updated.id);
    }

    // Evaluate open LIMIT orders for stocks that ticked and emit matched/rejected events.
    let matchedOrdersCount = 0;
    const allMatchedTrades: ReturnType<typeof formatTradeDto>[] = [];
    const allRejectedOrderIds: string[] = [];

    for (const stockId of movedStockIds) {
      const hasOpenLimit = await prisma.order.count({
        where: {
          stockId,
          status: { in: ["OPEN", "PARTIAL"] },
        },
      });
      if (hasOpenLimit === 0) continue;

      const matchRes = await matchOpenLimitOrdersForStock(stockId);
      matchedOrdersCount += matchRes.matchedCount;
      allMatchedTrades.push(...matchRes.trades);
      allRejectedOrderIds.push(...matchRes.rejectedOrderIds);
    }

    if (allMatchedTrades.length > 0 || allRejectedOrderIds.length > 0) {
      await broadcastLimitMatchEvents(
        { trades: allMatchedTrades, rejectedOrderIds: allRejectedOrderIds },
        now.toISOString()
      );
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
