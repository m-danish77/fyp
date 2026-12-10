import { UserRole } from "@/types/auth";
import { MarketQuote, OrderSide } from "@/types/market";
import { OrderRecord, TradeRecord } from "@/types/order";
import { TransactionType } from "@/types/wallet";

export interface AdminMarketStatus {
  isMarketOpen: boolean;
  mode: string;
  updatedAt: string;
}

export interface AdminOverviewResponse {
  users: {
    total: number;
    active: number;
    inactive: number;
    admins: number;
  };
  stocks: {
    total: number;
    active: number;
    inactive: number;
  };
  orders: {
    total: number;
    open: number;
    filled: number;
  };
  trades: {
    total: number;
    totalVolumeShares: number;
    totalVolumePkr: number;
  };
  transactions: {
    total: number;
  };
  market: AdminMarketStatus;
}

export interface AdminUserItem {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  balance: number;
  currency: string;
  ordersCount: number;
  tradesCount: number;
  holdingsCount: number;
}

export interface AdminUsersResponse {
  users: AdminUserItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminStocksResponse {
  stocks: MarketQuote[];
  sectors: string[];
}

export interface AdminUserSummaryRef {
  id: string;
  email: string;
  fullName: string;
}

export interface AdminOrderItem extends OrderRecord {
  user: AdminUserSummaryRef;
}

export interface AdminOrdersResponse {
  orders: AdminOrderItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminTradeItem extends TradeRecord {
  user: AdminUserSummaryRef;
}

export interface AdminTradesResponse {
  trades: AdminTradeItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminTransactionItem {
  id: string;
  userId: string;
  user: AdminUserSummaryRef;
  type: TransactionType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceId: string | null;
  description: string | null;
  createdAt: string;
}

export interface AdminTransactionsResponse {
  transactions: AdminTransactionItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export type AdminOrderSideFilter = "" | OrderSide;
