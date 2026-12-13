import { HISTORY_RANGE_CONFIG } from "./historyRange";
import type { HistoryRange, MarketQuote, PriceCandleDTO } from "./types";

const AVERAGE_SESSION_MS = 5.5 * 60 * 60 * 1000;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function startOfDayUtc(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

/** Monday 00:00 UTC, used for weekly candles. */
function startOfWeekUtc(date: Date): Date {
  const day = startOfDayUtc(date);
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - offset * 24 * 60 * 60 * 1000);
}

function alignEnd(now: Date, range: HistoryRange, intervalMs: number): Date {
  if (range === "1Y") return startOfWeekUtc(now);
  if (range === "1W" || range === "1M") return startOfDayUtc(now);
  return new Date(Math.floor(now.getTime() / intervalMs) * intervalMs);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Small, fast, deterministic PRNG so a range renders the same series. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-9);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Builds a complete simulated OHLC series for ranges the database cannot
 * cover. The path is a Brownian bridge anchored to the stock's previous close
 * (short intraday windows) or to a seeded multi-period trend, and always ends
 * at the live price so the chart matches the quote.
 */
export function buildSyntheticHistory(
  stock: MarketQuote,
  range: HistoryRange
): PriceCandleDTO[] {
  const config = HISTORY_RANGE_CONFIG[range];
  const count = config.candleCount;
  const endPrice = stock.price > 0 ? stock.price : stock.previousClose;
  const random = mulberry32(hashString(`${stock.symbol}:${range}`));

  const anchoredToPreviousClose =
    range === "1D" || range === "1m" || range === "5m";
  const startPrice = anchoredToPreviousClose
    ? stock.previousClose > 0
      ? stock.previousClose
      : endPrice
    : endPrice / (1 + (random() * 2 - 1) * config.trendRange);

  const logStart = Math.log(Math.max(startPrice, 0.01));
  const logEnd = Math.log(Math.max(endPrice, 0.01));
  const noise: number[] = [0];

  for (let index = 1; index < count; index++) {
    noise.push(noise[index - 1] + gaussian(random) * config.volatility);
  }

  // Pin the bridge so the final close is exactly the live price.
  const bridgeEnd = noise[count - 1] ?? 0;
  const endBucket = alignEnd(new Date(), range, config.intervalMs);
  const dailyVolume = Math.max(stock.volume, 15_000);

  const candles: PriceCandleDTO[] = [];

  for (let index = 0; index < count; index++) {
    const progress = count === 1 ? 1 : index / (count - 1);
    const bridged = noise[index] - bridgeEnd * progress;
    const close =
      index === count - 1
        ? endPrice
        : round2(
            Math.max(
              0.01,
              Math.exp(logStart + (logEnd - logStart) * progress + bridged)
            )
          );

    const open =
      index === 0
        ? round2(close * (1 - (random() * 2 - 1) * config.volatility * 0.5))
        : candles[index - 1].close;
    const bodyHigh = Math.max(open, close);
    const bodyLow = Math.min(open, close);
    const wick = config.volatility * (0.25 + random() * 0.7);
    const high = round2(bodyHigh * (1 + wick));
    const low = round2(Math.max(0.01, bodyLow * (1 - wick)));

    const volume = Math.max(
      1,
      Math.round(
        config.intervalMs < 24 * 60 * 60 * 1000
          ? dailyVolume *
              Math.min(1, config.intervalMs / AVERAGE_SESSION_MS) *
              (0.35 + random() * 1.3)
          : range === "1Y"
          ? dailyVolume * 5 * (0.65 + random() * 0.75)
          : dailyVolume * (0.55 + random() * 1.05)
      )
    );

    candles.push({
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume,
      timeframe: config.timeframe,
      recordedAt: new Date(
        endBucket.getTime() - (count - 1 - index) * config.intervalMs
      ).toISOString(),
    });
  }

  return candles;
}
