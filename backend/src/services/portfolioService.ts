import { OrderSide, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { computeBuyingPower, serializeBuyingPower } from "./orderService";

export interface PortfolioHoldingDTO {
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

/**
 * Computes total realized P&L across the user's chronological trade ledger
 * using the weighted-average cost basis method.
 */
async function computeRealizedPnl(userId: string): Promise<Prisma.Decimal> {
  const trades = await prisma.trade.findMany({
    where: { userId },
    select: {
      stockId: true,
      side: true,
      quantity: true,
      totalAmount: true,
    },
    orderBy: [{ executedAt: "asc" }, { id: "asc" }],
  });

  const positions = new Map<
    string,
    { qty: number; totalCost: Prisma.Decimal }
  >();
  let totalRealized = new Prisma.Decimal(0);

  for (const trade of trades) {
    const pos = positions.get(trade.stockId) ?? {
      qty: 0,
      totalCost: new Prisma.Decimal(0),
    };
    const tradeAmount = new Prisma.Decimal(trade.totalAmount);

    if (trade.side === OrderSide.BUY) {
      pos.qty += trade.quantity;
      pos.totalCost = pos.totalCost.plus(tradeAmount);
      positions.set(trade.stockId, pos);
      continue;
    }

    // SELL: realize gain/loss against current weighted average cost.
    if (pos.qty > 0) {
      const avgCost = pos.totalCost.div(pos.qty);
      const sellQty = Math.min(trade.quantity, pos.qty);
      const costBasisSold = avgCost.mul(sellQty);
      totalRealized = totalRealized.plus(tradeAmount.minus(costBasisSold));
      pos.qty -= sellQty;
      pos.totalCost =
        pos.qty === 0
          ? new Prisma.Decimal(0)
          : pos.totalCost.minus(costBasisSold);
      positions.set(trade.stockId, pos);
    }
  }

  return totalRealized.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Computes all active holdings and aggregate valuation metrics for the user.
 */
export async function getPortfolioHoldings(userId: string) {
  const rows = await prisma.holding.findMany({
    where: {
      userId,
      quantity: { gt: 0 },
    },
    include: {
      stock: true,
    },
    orderBy: {
      stock: { symbol: "asc" },
    },
  });

  let totalInvestedDec = new Prisma.Decimal(0);
  let totalCurrentDec = new Prisma.Decimal(0);
  let totalDayChangeDec = new Prisma.Decimal(0);
  let totalPrevValueDec = new Prisma.Decimal(0);
  let totalSharesHeld = 0;

  const intermediate = rows.map((row) => {
    const qty = row.quantity;
    const avgPriceDec = new Prisma.Decimal(row.averagePrice);
    const currentPriceDec = new Prisma.Decimal(row.stock.currentPrice);
    const prevCloseDec = new Prisma.Decimal(row.stock.previousClose);

    const investedDec = avgPriceDec
      .mul(qty)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const currentDec = currentPriceDec
      .mul(qty)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const unrealizedDec = currentDec.minus(investedDec);
    const dayChangePerShare = currentPriceDec.minus(prevCloseDec);
    const dayChangeValDec = dayChangePerShare
      .mul(qty)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const prevValDec = prevCloseDec
      .mul(qty)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    totalInvestedDec = totalInvestedDec.plus(investedDec);
    totalCurrentDec = totalCurrentDec.plus(currentDec);
    totalDayChangeDec = totalDayChangeDec.plus(dayChangeValDec);
    totalPrevValueDec = totalPrevValueDec.plus(prevValDec);
    totalSharesHeld += qty;

    const investedNum = Number(investedDec);
    const unrealizedNum = Number(unrealizedDec);
    const prevCloseNum = Number(prevCloseDec);
    const dayChangeNum = Number(dayChangePerShare);

    return {
      id: row.id,
      symbol: row.stock.symbol,
      stockName: row.stock.name,
      sector: row.stock.sector,
      quantity: qty,
      averagePrice: Number(avgPriceDec.toDecimalPlaces(4)),
      currentPrice: Number(currentPriceDec),
      previousClose: prevCloseNum,
      investedValue: investedNum,
      currentValue: Number(currentDec),
      unrealizedPnl: unrealizedNum,
      unrealizedPnlPercent:
        investedNum > 0
          ? Number(((unrealizedNum / investedNum) * 100).toFixed(2))
          : 0,
      dayChange: Number(dayChangeNum.toFixed(2)),
      dayChangeValue: Number(dayChangeValDec),
      dayChangePercent:
        prevCloseNum > 0
          ? Number(((dayChangeNum / prevCloseNum) * 100).toFixed(2))
          : 0,
      updatedAt: row.updatedAt.toISOString(),
    };
  });

  const totalCurrentNum = Number(totalCurrentDec);
  const holdings: PortfolioHoldingDTO[] = intermediate.map((item) => ({
    ...item,
    weightPercent:
      totalCurrentNum > 0
        ? Number(((item.currentValue / totalCurrentNum) * 100).toFixed(2))
        : 0,
  }));

  const totalInvested = Number(totalInvestedDec);
  const totalHoldingsValue = Number(totalCurrentDec);
  const totalUnrealizedPnl = Number(
    totalCurrentDec.minus(totalInvestedDec).toFixed(2)
  );
  const totalUnrealizedPnlPercent =
    totalInvested > 0
      ? Number(((totalUnrealizedPnl / totalInvested) * 100).toFixed(2))
      : 0;
  const totalDayChange = Number(totalDayChangeDec);
  const totalPrevValue = Number(totalPrevValueDec);
  const totalDayChangePercent =
    totalPrevValue > 0
      ? Number(((totalDayChange / totalPrevValue) * 100).toFixed(2))
      : 0;

  return {
    holdings,
    totals: {
      holdingsCount: holdings.length,
      totalSharesHeld,
      totalInvested,
      totalHoldingsValue,
      totalUnrealizedPnl,
      totalUnrealizedPnlPercent,
      totalDayChange,
      totalDayChangePercent,
    },
  };
}

/**
 * Computes full portfolio summary including virtual cash, buying power,
 * holdings valuation, unrealized P&L, realized P&L, and total account equity.
 */
export async function getPortfolioSummary(userId: string) {
  const [bp, holdingsData, realizedPnlDec] = await Promise.all([
    computeBuyingPower(prisma, userId),
    getPortfolioHoldings(userId),
    computeRealizedPnl(userId),
  ]);

  const serializedBp = serializeBuyingPower(bp);
  const totalRealizedPnl = Number(realizedPnlDec);
  const totalPnl = Number(
    (holdingsData.totals.totalUnrealizedPnl + totalRealizedPnl).toFixed(2)
  );
  const totalEquity = Number(
    (serializedBp.cashBalance + holdingsData.totals.totalHoldingsValue).toFixed(2)
  );

  return {
    summary: {
      ...serializedBp,
      ...holdingsData.totals,
      totalRealizedPnl,
      totalPnl,
      totalEquity,
    },
    holdings: holdingsData.holdings,
  };
}
