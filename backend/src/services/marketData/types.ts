export type HistoryRange =
  | "1m"
  | "5m"
  | "1h"
  | "4h"
  | "1D"
  | "1W"
  | "1M"
  | "1Y";

/**
 * Where a history response came from. Database-backed series are seeded or
 * simulator-generated candles; the model series is generated on the fly for
 * windows the database does not cover at a useful resolution.
 */
export type HistorySource = "PRICE_HISTORY" | "SIMULATED_MODEL";

export interface MarketQuote {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePercent: number;
  volume: number;
  isActive: boolean;
  isSimulated: boolean;
  updatedAt: string;
}

export interface PriceCandleDTO {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  timeframe: string;
  recordedAt: string;
}

export interface MarketIndexQuote {
  name: string;
  value: number;
  change: number;
  changePercent: number;
  isSimulated: true;
}

export interface StockHistoryResult {
  stock: MarketQuote;
  range: HistoryRange;
  candles: PriceCandleDTO[];
  source: HistorySource;
  isSimulated: true;
}

export interface MarketOverviewResult {
  isSimulated: true;
  marketStatus: "SIMULATED_OPEN" | "SIMULATED_CLOSED";
  indices: MarketIndexQuote[];
  stocks: MarketQuote[];
}

/**
 * Abstract market-data provider contract so historical feeds, sample data, or
 * the simulated price engine can be swapped without changing the trading engine.
 */
export interface MarketDataProvider {
  listStocks(options?: { search?: string; sector?: string }): Promise<MarketQuote[]>;
  listSectors(): Promise<string[]>;
  getStockBySymbol(symbol: string): Promise<MarketQuote>;
  getStockHistory(symbol: string, range: HistoryRange): Promise<StockHistoryResult>;
  getMarketOverview(): Promise<MarketOverviewResult>;
}
