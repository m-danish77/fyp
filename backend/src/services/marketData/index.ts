import { PostgresSimulatedMarketDataProvider } from "./postgresMarketProvider";
import { MarketDataProvider } from "./types";

export type {
  HistoryRange,
  MarketDataProvider,
  MarketIndexQuote,
  MarketOverviewResult,
  MarketQuote,
  PriceCandleDTO,
  StockHistoryResult,
} from "./types";
export { formatStockQuote } from "./postgresMarketProvider";

/**
 * Active market-data service instance used across REST routes, trading engine,
 * portfolio valuation, and future real-time tick streaming.
 */
export const marketDataService: MarketDataProvider =
  new PostgresSimulatedMarketDataProvider();
