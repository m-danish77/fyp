import { PriceTimeframe, Prisma, Stock } from "@prisma/client";
import { SAMPLE_INDICES } from "../../data/sampleStocks";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/errors";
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
  PriceCandleDTO,
  StockHistoryResult,
} from "./types";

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
 * Generates deterministic simulated intraday points when minute/hourly candles
 * are not yet stored in price_history for 1D view.
 */
function buildIntradayPreviewCandles(stock: MarketQuote): PriceCandleDTO[] {
  const points = 16;
  const now = new Date();
  const startOfSession = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      4,
      30,
      0
    )
  );
  const spread = Math.max(stock.high - stock.low, stock.price * 0.012);
  const seed = stock.symbol
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  let prev = stock.open;
  const candles: PriceCandleDTO[] = [];

  for (let i = 0; i < points; i++) {
    const progress = i / (points - 1);
    const linear = stock.open + (stock.price - stock.open) * progress;
    const wave =
      Math.sin((i + seed * 0.3) * 0.85) * spread * 0.22 * (1 - progress * 0.5);
    const close =
      i === points - 1
        ? stock.price
        : Number(
            Math.min(
              stock.high,
              Math.max(stock.low, linear + wave)
            ).toFixed(2)
          );
    const open = prev;
    const high = Number(Math.max(open, close, Math.min(stock.high, close + spread * 0.08)).toFixed(2));
    const low = Number(Math.min(open, close, Math.max(stock.low, close - spread * 0.08)).toFixed(2));
    const recordedAt = new Date(startOfSession.getTime() + i * 20 * 60 * 1000);

    candles.push({
      open,
      high,
      low,
      close,
      volume: Math.round(stock.volume / points),
      timeframe: "M15",
      recordedAt: recordedAt.toISOString(),
    });
    prev = close;
  }

  return candles;
}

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

    if (range === "1D") {
      const intraday = await prisma.priceHistory.findMany({
        where: {
          stockId: stock.id,
          timeframe: { in: [PriceTimeframe.M15, PriceTimeframe.H1] },
        },
        orderBy: { recordedAt: "desc" },
        take: 24,
      });

      const candles =
        intraday.length >= 4
          ? intraday.reverse().map((c) => ({
              open: Number(c.open),
              high: Number(c.high),
              low: Number(c.low),
              close: Number(c.close),
              volume: Number(c.volume),
              timeframe: c.timeframe,
              recordedAt: c.recordedAt.toISOString(),
            }))
          : buildIntradayPreviewCandles(stock);

      return {
        stock,
        range,
        candles,
        isSimulated: true,
      };
    }

    const take = range === "1W" ? 7 : 30;
    const rows = await prisma.priceHistory.findMany({
      where: {
        stockId: stock.id,
        timeframe: PriceTimeframe.D1,
      },
      orderBy: { recordedAt: "desc" },
      take,
    });

    const candles = rows.reverse().map((c) => ({
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume),
      timeframe: c.timeframe,
      recordedAt: c.recordedAt.toISOString(),
    }));

    return {
      stock,
      range,
      candles,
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
      indices: SAMPLE_INDICES,
      stocks,
    };

    await setCachedMarketOverview(overview);
    return overview;
  }
}
