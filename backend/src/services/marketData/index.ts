import { PostgresSimulatedMarketDataProvider } from "./postgresMarketProvider";
import { MarketDataProvider } from "./types";

export type {
  HistoryRange,
  HistorySource,
  MarketDataProvider,
  MarketIndexQuote,
  MarketOverviewResult,
  MarketQuote,
  PriceCandleDTO,
  StockHistoryResult,
} from "./types";
export { HISTORY_RANGES, HISTORY_RANGE_CONFIG } from "./historyRange";
export { buildSyntheticHistory } from "./syntheticHistory";
export { formatStockQuote } from "./postgresMarketProvider";
export { buildSimulatedIndices } from "./indices";

/**
 * Active market-data service instance used across REST routes, trading engine,
 * portfolio valuation, and future real-time tick streaming.
 */
export const marketDataService: MarketDataProvider =
  new PostgresSimulatedMarketDataProvider();
