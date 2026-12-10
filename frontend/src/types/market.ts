export type DashboardTab =
  | "dashboard"
  | "orders"
  | "holdings"
  | "positions"
  | "funds";

export type ChartTimeframe = "1D" | "1W" | "1M";

export type OrderSide = "BUY" | "SELL";
export type OrderType = "MARKET" | "LIMIT";

export interface StockPreview {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  isSimulated: true;
}

export interface MarketQuote extends StockPreview {
  id: string;
  change: number;
  changePercent: number;
  isActive: boolean;
  updatedAt: string;
}

export interface PriceCandle {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  timeframe: string;
  recordedAt: string;
}

export interface StocksListResponse {
  isSimulated: boolean;
  sectors: string[];
  stocks: MarketQuote[];
}

export interface StockDetailResponse {
  isSimulated: boolean;
  stock: MarketQuote;
}

export interface StockHistoryResponse {
  stock: MarketQuote;
  range: ChartTimeframe;
  candles: PriceCandle[];
  isSimulated: boolean;
}

export interface WatchlistItem {
  id: string;
  addedAt: string;
  stock: MarketQuote;
}

export interface WatchlistResponse {
  items: WatchlistItem[];
}

export interface IndexPreview {
  name: string;
  value: number;
  change: number;
  changePercent: number;
  isSimulated: true;
}

export interface MarketPreviewResponse {
  isSimulated: boolean;
  marketStatus: string;
  indices: IndexPreview[];
  stocks: StockPreview[];
}
