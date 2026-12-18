import type {
  ChartTimeframe,
  PriceCandle,
  StockPreview,
} from "@/types/market";

/**
 * Ordered chart windows used by every chart in the app.
 *
 * `1D`, `1W` and `1M` mirror the labels used by the trading UI; the lowercase
 * `m`/`h` windows are intraday. Both the dashboard and stock-detail selectors
 * read this list so the set of ranges cannot drift apart.
 */
export const CHART_TIMEFRAMES: ChartTimeframe[] = [
  "1m",
  "5m",
  "1h",
  "4h",
  "1D",
  "1W",
  "1M",
  "1Y",
];

export const TIMEFRAME_LABELS: Record<ChartTimeframe, string> = {
  "1m": "1 minute",
  "5m": "5 minutes",
  "1h": "1 hour",
  "4h": "4 hours",
  "1D": "1 day",
  "1W": "1 week",
  "1M": "1 month",
  "1Y": "1 year",
};

interface CandleConfig {
  intervalMs: number;
  candleCount: number;
  timeframe: string;
  volatility: number;
  /** Multi-period trend used when the window is longer than one session. */
  trendRange: number;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const CANDLE_CONFIG: Record<ChartTimeframe, CandleConfig> = {
  "1m": {
    intervalMs: MINUTE,
    candleCount: 120,
    timeframe: "M1",
    volatility: 0.0016,
    trendRange: 0.008,
  },
  "5m": {
    intervalMs: 5 * MINUTE,
    candleCount: 144,
    timeframe: "M5",
    volatility: 0.0026,
    trendRange: 0.015,
  },
  "1h": {
    intervalMs: HOUR,
    candleCount: 120,
    timeframe: "H1",
    volatility: 0.005,
    trendRange: 0.04,
  },
  "4h": {
    intervalMs: 4 * HOUR,
    candleCount: 120,
    timeframe: "H4",
    volatility: 0.01,
    trendRange: 0.08,
  },
  "1D": {
    intervalMs: 15 * MINUTE,
    candleCount: 26,
    timeframe: "M15",
    volatility: 0.0022,
    trendRange: 0,
  },
  "1W": {
    intervalMs: DAY,
    candleCount: 7,
    timeframe: "D1",
    volatility: 0.008,
    trendRange: 0.04,
  },
  "1M": {
    intervalMs: DAY,
    candleCount: 30,
    timeframe: "D1",
    volatility: 0.009,
    trendRange: 0.1,
  },
  "1Y": {
    intervalMs: 7 * DAY,
    candleCount: 52,
    timeframe: "W1",
    volatility: 0.022,
    trendRange: 0.3,
  },
};

export function getTimeframeLabel(timeframe: ChartTimeframe): string {
  return TIMEFRAME_LABELS[timeframe];
}

/** Human-readable candle interval, e.g. "5-minute" or "daily". */
export function getCandleIntervalLabel(timeframe: ChartTimeframe): string {
  const config = CANDLE_CONFIG[timeframe];
  if (config.intervalMs === DAY) return "daily";
  if (config.intervalMs === 7 * DAY) return "weekly";
  if (config.intervalMs >= HOUR) {
    return `${config.intervalMs / HOUR}-hour`;
  }
  return `${config.intervalMs / MINUTE}-minute`;
}

export function getAxisLabel(iso: string, timeframe: ChartTimeframe): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  if (timeframe === "1Y") {
    return date.toLocaleDateString("en-PK", {
      month: "short",
      year: "2-digit",
    });
  }

  if (timeframe === "1W" || timeframe === "1M" || timeframe === "4h") {
    return date.toLocaleDateString("en-PK", {
      month: "short",
      day: "numeric",
    });
  }

  if (timeframe === "1h") {
    return date.toLocaleString("en-PK", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return date.toLocaleTimeString("en-PK", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getTooltipLabel(
  iso: string,
  timeframe: ChartTimeframe
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  if (timeframe === "1Y") {
    return date.toLocaleDateString("en-PK", {
      month: "long",
      year: "numeric",
    });
  }

  if (timeframe === "1W" || timeframe === "1M") {
    return date.toLocaleDateString("en-PK", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  return date.toLocaleString("en-PK", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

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

function startOfDayUtc(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function startOfWeekUtc(date: Date): Date {
  const day = startOfDayUtc(date);
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - offset * DAY);
}

function alignBucket(
  now: Date,
  timeframe: ChartTimeframe,
  intervalMs: number
): Date {
  if (timeframe === "1Y") return startOfWeekUtc(now);
  if (timeframe === "1W" || timeframe === "1M") return startOfDayUtc(now);
  return new Date(Math.floor(now.getTime() / intervalMs) * intervalMs);
}

function alignEnd(
  now: Date,
  timeframe: ChartTimeframe,
  intervalMs: number
): Date {
  return alignBucket(now, timeframe, intervalMs);
}

/**
 * True when a candle's recordedAt belongs to the bucket currently in progress
 * for the selected timeframe. Only the live bucket may be overlaid with the
 * latest quote; closed historical buckets must stay immutable.
 */
export function isCurrentCandleBucket(
  recordedAt: string,
  timeframe: ChartTimeframe,
  now: Date = new Date()
): boolean {
  const date = new Date(recordedAt);
  if (Number.isNaN(date.getTime())) return false;
  const intervalMs = CANDLE_CONFIG[timeframe].intervalMs;
  return (
    alignBucket(date, timeframe, intervalMs).getTime() ===
    alignBucket(now, timeframe, intervalMs).getTime()
  );
}

/**
 * Offline fallback used when the history endpoint is unreachable. Mirrors the
 * server model so charts stay complete on every timeframe without the API.
 */
export function buildSimulatedCandles(
  stock: StockPreview,
  timeframe: ChartTimeframe
): PriceCandle[] {
  const config = CANDLE_CONFIG[timeframe];
  const count = config.candleCount;
  const endPrice = stock.price > 0 ? stock.price : stock.previousClose;
  const random = mulberry32(hashString(`${stock.symbol}:${timeframe}`));

  const anchoredToPreviousClose =
    timeframe === "1D" || timeframe === "1m" || timeframe === "5m";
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

  const bridgeEnd = noise[count - 1] ?? 0;
  const endBucket = alignEnd(new Date(), timeframe, config.intervalMs);
  const dailyVolume = Math.max(stock.volume, 15_000);

  const candles: PriceCandle[] = [];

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

    const volume = Math.max(
      1,
      Math.round(
        config.intervalMs < DAY
          ? dailyVolume *
              Math.min(1, config.intervalMs / (5.5 * HOUR)) *
              (0.35 + random() * 1.3)
          : timeframe === "1Y"
          ? dailyVolume * 5 * (0.65 + random() * 0.75)
          : dailyVolume * (0.55 + random() * 1.05)
      )
    );

    candles.push({
      open,
      high: Math.max(round2(bodyHigh * (1 + wick)), open, close),
      low: Math.min(round2(Math.max(0.01, bodyLow * (1 - wick))), open, close),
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
