export type TransactionType =
  | "INITIAL_CREDIT"
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "BUY_DEBIT"
  | "SELL_CREDIT";

export interface WalletAccount {
  id: string;
  balance: number;
  currency: string;
  updatedAt: string;
}

export interface WalletSummaryTotals {
  totalInitialCredit: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalBuyDebits: number;
  totalSellCredits: number;
  transactionCount: number;
  reservedCash?: number;
  withdrawableBalance?: number;
}

export interface WalletSummaryResponse {
  account: WalletAccount;
  summary: WalletSummaryTotals;
  isVirtual: boolean;
}

export interface WalletTransactionItem {
  id: string;
  type: TransactionType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceId: string | null;
  description: string | null;
  createdAt: string;
}

export interface WalletMutationResponse {
  account: WalletAccount;
  transaction: WalletTransactionItem;
}

export interface WalletTransactionsResponse {
  transactions: WalletTransactionItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
