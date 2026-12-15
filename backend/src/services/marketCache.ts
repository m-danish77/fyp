import {
  deleteCacheKeys,
  getCachedJson,
  getRedisCommandClient,
  setCachedJson,
} from "../lib/redis";
import type { MarketOverviewResult, MarketQuote } from "./marketData/types";

const QUOTE_TTL_SECONDS = 120;
const ALL_QUOTES_TTL_SECONDS = 30;
const OVERVIEW_TTL_SECONDS = 15;

export function quoteCacheKey(symbol: string): string {
  return `stock:quote:${symbol.trim().toUpperCase()}`;
}

export const ALL_QUOTES_CACHE_KEY = "market:quotes:all";
export const MARKET_OVERVIEW_CACHE_KEY = "market:overview";

export async function getCachedQuote(
  symbol: string
): Promise<MarketQuote | null> {
  return getCachedJson<MarketQuote>(quoteCacheKey(symbol));
}

export async function setCachedQuote(quote: MarketQuote): Promise<void> {
  await setCachedJson(quoteCacheKey(quote.symbol), quote, QUOTE_TTL_SECONDS);
}

export async function getCachedAllQuotes(): Promise<MarketQuote[] | null> {
  return getCachedJson<MarketQuote[]>(ALL_QUOTES_CACHE_KEY);
}

/**
 * Pipelines individual `stock:quote:<SYMBOL>` entries alongside `market:quotes:all`
 * in a single Redis round-trip.
 */
export async function setCachedQuotes(quotes: MarketQuote[]): Promise<void> {
  const client = getRedisCommandClient();
  if (!client || quotes.length === 0) return;

  try {
    const pipeline = client.pipeline();
    for (const quote of quotes) {
      pipeline.set(
        quoteCacheKey(quote.symbol),
        JSON.stringify(quote),
        "EX",
        QUOTE_TTL_SECONDS
      );
    }
    pipeline.set(
      ALL_QUOTES_CACHE_KEY,
      JSON.stringify(quotes),
      "EX",
      ALL_QUOTES_TTL_SECONDS
    );
    const pipelineResult = await pipeline.exec();
    if (pipelineResult) {
      for (const [err] of pipelineResult) {
        if (err) {
          console.warn("[PSX Market Cache] Pipeline write error:", err.message);
          break;
        }
      }
    }
  } catch {
    // Non-fatal cache write failure
  }
}

export async function getCachedMarketOverview(): Promise<MarketOverviewResult | null> {
  return getCachedJson<MarketOverviewResult>(MARKET_OVERVIEW_CACHE_KEY);
}

export async function setCachedMarketOverview(
  overview: MarketOverviewResult
): Promise<void> {
  await setCachedJson(
    MARKET_OVERVIEW_CACHE_KEY,
    overview,
    OVERVIEW_TTL_SECONDS
  );
}

export async function invalidateMarketCache(symbols: string[] = []): Promise<void> {
  const keys = [
    ALL_QUOTES_CACHE_KEY,
    MARKET_OVERVIEW_CACHE_KEY,
    ...symbols.map(quoteCacheKey),
  ];
  await deleteCacheKeys(keys);
}
