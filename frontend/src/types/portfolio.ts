export interface PortfolioHolding {
  id: string;
  symbol: string;
  stockName: string;
  sector: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  previousClose: number;
  investedValue: number;
  currentValue: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  dayChange: number;
  dayChangeValue: number;
  dayChangePercent: number;
  weightPercent: number;
  updatedAt: string;
}

export interface PortfolioSummary {
  cashBalance: number;
  reservedCash: number;
  availableBuyingPower: number;
  holdingsCount: number;
  totalSharesHeld: number;
  totalInvested: number;
  totalHoldingsValue: number;
  totalUnrealizedPnl: number;
  totalUnrealizedPnlPercent: number;
  totalDayChange: number;
  totalDayChangePercent: number;
  totalRealizedPnl: number;
  totalPnl: number;
  totalEquity: number;
}

export interface PortfolioSummaryResponse {
  summary: PortfolioSummary;
  holdings: PortfolioHolding[];
}

export interface PortfolioHoldingsResponse {
  holdings: PortfolioHolding[];
  totals: {
    holdingsCount: number;
    totalSharesHeld: number;
    totalInvested: number;
    totalHoldingsValue: number;
    totalUnrealizedPnl: number;
    totalUnrealizedPnlPercent: number;
    totalDayChange: number;
    totalDayChangePercent: number;
  };
}
