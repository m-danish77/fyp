import type { HistoryRange } from "./types";

export interface HistoryRangeConfig {
  /** Candle interval in milliseconds. */
  intervalMs: number;
  /** Number of candles returned for the window. */
  candleCount: number;
  /** OHLC timeframe label attached to each candle. */
  timeframe: string;
  /** Per-candle log volatility used by the synthetic price model. */
  volatility: number;
  /** Which stored candles can satisfy this window, if any. */
  source: "intraday" | "daily" | "none";
  /** Minimum stored candles before the database series is preferred. */
  minRealCandles: number;
  /** Rows to read when the database series is used. */
  take: number;
  /** Absolute move across the whole window used when synthesising a series. */
  trendRange: number;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Chart windows offered by the stock history API.
 *
 * Intraday windows use minute/hour buckets, the day window uses the stored
 * 15-minute candles from the simulator, and the weekly/monthly windows reuse
 * stored daily candles. Windows the database cannot populate at a useful
 * resolution (minutes, 4-hour, yearly) come from the deterministic model in
 * `syntheticHistory.ts`, so every range always returns a complete series.
 */
export const HISTORY_RANGE_CONFIG: Record<HistoryRange, HistoryRangeConfig> = {
  "1m": {
    intervalMs: MINUTE,
    candleCount: 120,
    timeframe: "M1",
    volatility: 0.0016,
    source: "none",
    minRealCandles: 0,
    take: 0,
    trendRange: 0.008,
  },
  "5m": {
    intervalMs: 5 * MINUTE,
    candleCount: 144,
    timeframe: "M5",
    volatility: 0.0026,
    source: "none",
    minRealCandles: 0,
    take: 0,
    trendRange: 0.015,
  },
  "1h": {
    intervalMs: HOUR,
    candleCount: 120,
    timeframe: "H1",
    volatility: 0.005,
    source: "none",
    minRealCandles: 0,
    take: 0,
    trendRange: 0.04,
  },
  "4h": {
    intervalMs: 4 * HOUR,
    candleCount: 120,
    timeframe: "H4",
    volatility: 0.01,
    source: "none",
    minRealCandles: 0,
    take: 0,
    trendRange: 0.08,
  },
  "1D": {
    intervalMs: 15 * MINUTE,
    candleCount: 26,
    timeframe: "M15",
    volatility: 0.0022,
    source: "intraday",
    minRealCandles: 6,
    take: 26,
    trendRange: 0,
  },
  "1W": {
    intervalMs: DAY,
    candleCount: 7,
    timeframe: "D1",
    volatility: 0.008,
    source: "daily",
    minRealCandles: 5,
    take: 7,
    trendRange: 0.04,
  },
  "1M": {
    intervalMs: DAY,
    candleCount: 30,
    timeframe: "D1",
    volatility: 0.009,
    source: "daily",
    minRealCandles: 20,
    take: 30,
    trendRange: 0.1,
  },
  "1Y": {
    intervalMs: 7 * DAY,
    candleCount: 52,
    timeframe: "W1",
    volatility: 0.022,
    source: "none",
    minRealCandles: 0,
    take: 0,
    trendRange: 0.3,
  },
};

export const HISTORY_RANGES = Object.keys(
  HISTORY_RANGE_CONFIG
) as HistoryRange[];
