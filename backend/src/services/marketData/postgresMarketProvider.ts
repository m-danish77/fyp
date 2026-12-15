import { PriceTimeframe, Prisma, Stock } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/errors";
import { buildSimulatedIndices } from "./indices";
import {
  getCachedAllQuotes,
  getCachedMarketOverview,
  getCachedQuote,
  setCachedMarketOverview,
  setCachedQuote,
  setCachedQuotes,
} from "../marketCache";
import {
  HistoryRange,
  MarketDataProvider,
  MarketOverviewResult,
  MarketQuote,
  StockHistoryResult,
} from "./types";
import { HISTORY_RANGE_CONFIG } from "./historyRange";
import { buildSyntheticHistory } from "./syntheticHistory";

export function formatStockQuote(stock: Stock): MarketQuote {
  const price = Number(stock.currentPrice);
  const previousClose = Number(stock.previousClose);
  const change = Number((price - previousClose).toFixed(2));
  const changePercent =
    previousClose > 0
      ? Number(((change / previousClose) * 100).toFixed(2))
      : 0;

  return {
    id: stock.id,
    symbol: stock.symbol,
    name: stock.name,
    sector: stock.sector,
    price,
    previousClose,
    open: Number(stock.openPrice),
    high: Number(stock.highPrice),
    low: Number(stock.lowPrice),
    change,
    changePercent,
    volume: Number(stock.volume),
    isActive: stock.isActive,
    isSimulated: stock.isSimulated,
    updatedAt: stock.updatedAt.toISOString(),
  };
}

/**
 * Reads stored candles when the requested window has a useful amount of real
 * history, and otherwise fills the range from the deterministic model so every
 * timeframe returns a complete, consistent series.
 */
export class PostgresSimulatedMarketDataProvider implements MarketDataProvider {
  async listStocks(options?: {
    search?: string;
    sector?: string;
  }): Promise<MarketQuote[]> {
    const search = options?.search?.trim();
    const sector = options?.sector?.trim();
    const isUnfiltered = !search && (!sector || sector === "ALL");

    if (isUnfiltered) {
      const cached = await getCachedAllQuotes();
      if (cached && cached.length > 0) {
        return cached;
      }
    }

    const where: Prisma.StockWhereInput = {
      isActive: true,
      ...(sector && sector !== "ALL" ? { sector } : {}),
      ...(search
        ? {
            OR: [
              { symbol: { contains: search, mode: "insensitive" } },
              { name: { contains: search, mode: "insensitive" } },
              { sector: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const rows = await prisma.stock.findMany({
      where,
      orderBy: { symbol: "asc" },
    });

    const formatted = rows.map(formatStockQuote);
    if (isUnfiltered && formatted.length > 0) {
      await setCachedQuotes(formatted);
    }

    return formatted;
  }

  async listSectors(): Promise<string[]> {
    const rows = await prisma.stock.findMany({
      where: { isActive: true },
      distinct: ["sector"],
      select: { sector: true },
      orderBy: { sector: "asc" },
    });

    return rows.map((r) => r.sector);
  }

  async getStockBySymbol(symbol: string): Promise<MarketQuote> {
    const normalized = symbol.trim().toUpperCase();
    const cached = await getCachedQuote(normalized);
    if (cached && cached.isActive) {
      return cached;
    }

    const stock = await prisma.stock.findUnique({
      where: { symbol: normalized },
    });

    if (!stock || !stock.isActive) {
      throw new AppError(`Stock '${normalized}' was not found.`, 404);
    }

    const quote = formatStockQuote(stock);
    await setCachedQuote(quote);
    return quote;
  }

  async getStockHistory(
    symbol: string,
    range: HistoryRange
  ): Promise<StockHistoryResult> {
    const stock = await this.getStockBySymbol(symbol);
    const config = HISTORY_RANGE_CONFIG[range];

    if (config.source !== "none") {
      const now = new Date();
      const rows = await prisma.priceHistory.findMany({
        where: {
          stockId: stock.id,
          timeframe:
            config.source === "intraday"
              ? PriceTimeframe.M15
              : PriceTimeframe.D1,
          // The day window only uses candles from the current UTC day so a
          // quiet morning cannot surface yesterday's intraday slices.
          ...(config.source === "intraday"
            ? {
                recordedAt: {
                  gte: new Date(
                    Date.UTC(
                      now.getUTCFullYear(),
                      now.getUTCMonth(),
                      now.getUTCDate()
                    )
                  ),
                },
              }
            : {}),
        },
        orderBy: { recordedAt: "desc" },
        take: config.take,
      });

      if (rows.length >= config.minRealCandles) {
        return {
          stock,
          range,
          candles: rows.reverse().map((candle) => ({
            open: Number(candle.open),
            high: Number(candle.high),
            low: Number(candle.low),
            close: Number(candle.close),
            volume: Number(candle.volume),
            timeframe: candle.timeframe,
            recordedAt: candle.recordedAt.toISOString(),
          })),
          source: "PRICE_HISTORY",
          isSimulated: true,
        };
      }
    }

    return {
      stock,
      range,
      candles: buildSyntheticHistory(stock, range),
      source: "SIMULATED_MODEL",
      isSimulated: true,
    };
  }

  async getMarketOverview(): Promise<MarketOverviewResult> {
    const cached = await getCachedMarketOverview();
    if (cached) {
      return cached;
    }

    const [setting, stocks] = await Promise.all([
      prisma.marketSetting.findUnique({ where: { id: 1 } }),
      this.listStocks(),
    ]);

    const overview: MarketOverviewResult = {
      isSimulated: true,
      marketStatus:
        setting?.isMarketOpen === false ? "SIMULATED_CLOSED" : "SIMULATED_OPEN",
      indices: buildSimulatedIndices(stocks),
      stocks,
    };

    await setCachedMarketOverview(overview);
    return overview;
  }
}
