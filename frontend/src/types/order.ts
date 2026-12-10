import { OrderSide, OrderType } from "@/types/market";

export type OrderStatus =
  | "PENDING"
  | "OPEN"
  | "PARTIAL"
  | "FILLED"
  | "CANCELLED"
  | "REJECTED";

export interface BuyingPowerSummary {
  cashBalance: number;
  reservedCash: number;
  availableBuyingPower: number;
}

export interface OrderRecord {
  id: string;
  symbol: string;
  stockName: string;
  sector: string;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  filledQuantity: number;
  remainingQuantity: number;
  limitPrice: number | null;
  currentMarketPrice: number;
  averageFillPrice: number | null;
  estimatedValue: number;
  status: OrderStatus;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderAvailability extends BuyingPowerSummary {
  symbol: string;
  isMarketOpen: boolean;
  ownedShares: number;
  reservedSellShares: number;
  unblockedShares: number;
}

export interface CreateOrderPayload {
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  limitPrice?: number;
}

export interface TradeRecord {
  id: string;
  orderId: string;
  symbol: string;
  stockName: string;
  sector: string;
  side: OrderSide;
  orderType: OrderType;
  orderStatus: OrderStatus;
  quantity: number;
  price: number;
  totalAmount: number;
  executedAt: string;
}

export interface TradesSummary {
  totalTrades: number;
  totalBuyShares: number;
  totalSellShares: number;
  totalBuyValue: number;
  totalSellValue: number;
}

export interface TradesListResponse {
  trades: TradeRecord[];
  summary: TradesSummary;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  ordersCount: number;
  userOrdersCount: number;
  source: "LIMIT_BOOK" | "SIMULATED_DEPTH" | "MIXED";
}

export interface StockOrderBookResponse {
  symbol: string;
  lastPrice: number;
  spread: number;
  isSimulated: boolean;
  openLimitOrderCount: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  updatedAt: string;
}

export interface OrderMutationResponse {
  order: OrderRecord;
  trade?: TradeRecord | null;
  buyingPower: BuyingPowerSummary;
}

export interface OrdersListResponse {
  orders: OrderRecord[];
  buyingPower: BuyingPowerSummary;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  ordersCount: number;
  userOrdersCount: number;
  source: "LIMIT_BOOK" | "SIMULATED_DEPTH" | "MIXED";
}

export interface StockOrderBookResponse {
  symbol: string;
  lastPrice: number;
  spread: number;
  isSimulated: boolean;
  openLimitOrderCount: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  updatedAt: string;
}
