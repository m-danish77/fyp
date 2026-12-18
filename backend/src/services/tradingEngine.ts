import {
  Order,
  OrderSide,
  OrderStatus,
  OrderType,
  Prisma,
  Stock,
  Trade,
  TransactionType,
} from "@prisma/client";
import { prisma } from "../lib/prisma";
import { INTERACTIVE_TRANSACTION_OPTIONS } from "../lib/transactionOptions";
import { AppError } from "../utils/errors";
import { buildPagination, getPaginationBounds } from "../utils/pagination";
import { applyAccountMutation, LockedAccountRow } from "./walletService";

export type OrderWithStock = Order & {
  stock: Pick<
    Stock,
    "id" | "symbol" | "name" | "sector" | "currentPrice" | "isActive"
  >;
};

type TradeWithRelations = Trade & {
  stock: Pick<Stock, "symbol" | "name" | "sector">;
  order: Pick<Order, "orderType" | "status" | "limitPrice">;
};

export interface ListTradesOptions {
  page: number;
  limit: number;
  side?: OrderSide;
  symbol?: string;
}

export function formatTradeDto(trade: TradeWithRelations) {
  return {
    id: trade.id,
    orderId: trade.orderId,
    symbol: trade.stock.symbol,
    stockName: trade.stock.name,
    sector: trade.stock.sector,
    side: trade.side,
    orderType: trade.order.orderType,
    orderStatus: trade.order.status,
    quantity: trade.quantity,
    price: Number(trade.price),
    totalAmount: Number(trade.totalAmount),
    executedAt: trade.executedAt.toISOString(),
  };
}

/**
 * Determines whether an order should execute immediately at the stock's current simulated price.
 */
export function isOrderImmediatelyExecutable(
  orderType: OrderType,
  side: OrderSide,
  currentPrice: Prisma.Decimal | number,
  limitPrice: Prisma.Decimal | number | null
): boolean {
  if (orderType === OrderType.MARKET) {
    return true;
  }
  if (limitPrice === null) {
    return false;
  }

  const market = new Prisma.Decimal(currentPrice);
  const limit = new Prisma.Decimal(limitPrice);

  return side === OrderSide.BUY
    ? limit.greaterThanOrEqualTo(market)
    : limit.lessThanOrEqualTo(market);
}

/**
 * Updates the user's holding position for a single executed trade fill.
 * Uses weighted average purchase price for BUY fills and reduces/deletes for SELL fills.
 */
async function updateHoldingForTrade(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    stockId: string;
    symbol: string;
    side: OrderSide;
    fillQuantity: number;
    executionPrice: Prisma.Decimal;
  }
) {
  const { userId, stockId, symbol, side, fillQuantity, executionPrice } = params;

  const existing = await tx.holding.findUnique({
    where: {
      userId_stockId: { userId, stockId },
    },
  });

  if (side === OrderSide.BUY) {
    if (!existing) {
      await tx.holding.create({
        data: {
          userId,
          stockId,
          quantity: fillQuantity,
          averagePrice: new Prisma.Decimal(executionPrice.toFixed(4)),
        },
      });
      return;
    }

    const prevQty = existing.quantity;
    const prevAvg = new Prisma.Decimal(existing.averagePrice);
    const newQty = prevQty + fillQuantity;
    const newTotalCost = prevAvg
      .mul(prevQty)
      .plus(executionPrice.mul(fillQuantity));
    const newAvg = newTotalCost
      .div(newQty)
      .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

    await tx.holding.update({
      where: { id: existing.id },
      data: {
        quantity: newQty,
        averagePrice: newAvg,
      },
    });
    return;
  }

  // SELL
  if (!existing || existing.quantity < fillQuantity) {
    throw new AppError(
      `Insufficient shares of ${symbol} to execute SELL trade. Available: ${
        existing?.quantity ?? 0
      }, required: ${fillQuantity}.`,
      400
    );
  }

  const remainingQty = existing.quantity - fillQuantity;
  if (remainingQty === 0) {
    await tx.holding.delete({
      where: { id: existing.id },
    });
  } else {
    await tx.holding.update({
      where: { id: existing.id },
      data: {
        quantity: remainingQty,
      },
    });
  }
}

/**
 * Executes an eligible order inside an active Prisma transaction.
 * Precondition: the caller has already acquired a row lock (`FOR UPDATE`) on `accounts`
 * for `order.userId` so wallet, holdings, order, and trade stay strictly consistent.
 */
export async function executeOrderInTransaction(
  tx: Prisma.TransactionClient,
  orderId: string,
  lockedAccount: LockedAccountRow,
  preloadedOrder?: OrderWithStock
) {
  const order = (preloadedOrder ??
    (await tx.order.findUnique({
      where: { id: orderId },
      include: {
        stock: {
          select: {
            id: true,
            symbol: true,
            name: true,
            sector: true,
            currentPrice: true,
            isActive: true,
          },
        },
      },
    }))) as OrderWithStock | null;

  if (!order) {
    throw new AppError("Order not found for execution.", 404);
  }

  if (
    order.status !== OrderStatus.PENDING &&
    order.status !== OrderStatus.OPEN &&
    order.status !== OrderStatus.PARTIAL
  ) {
    throw new AppError(
      `Order '${order.id}' with status '${order.status}' cannot be executed.`,
      400
    );
  }

  if (!order.stock.isActive) {
    throw new AppError(
      `Stock '${order.stock.symbol}' is inactive and cannot be traded.`,
      400
    );
  }

  const fillQuantity = order.quantity - order.filledQuantity;
  if (fillQuantity <= 0) {
    throw new AppError("Order has no remaining quantity to fill.", 400);
  }

  const executionPrice = new Prisma.Decimal(order.stock.currentPrice);
  const totalAmountDecimal = executionPrice
    .mul(fillQuantity)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const totalAmountNumber = Number(totalAmountDecimal.toFixed(2));

  // Create trade record first so its ID can serve as the wallet ledger referenceId.
  const trade = await tx.trade.create({
    data: {
      orderId: order.id,
      userId: order.userId,
      stockId: order.stockId,
      side: order.side,
      quantity: fillQuantity,
      price: executionPrice,
      totalAmount: totalAmountDecimal,
    },
    include: {
      stock: {
        select: {
          symbol: true,
          name: true,
          sector: true,
        },
      },
      order: {
        select: {
          orderType: true,
          status: true,
          limitPrice: true,
        },
      },
    },
  });

  const mutation = await applyAccountMutation(tx, {
    userId: order.userId,
    type:
      order.side === OrderSide.BUY
        ? TransactionType.BUY_DEBIT
        : TransactionType.SELL_CREDIT,
    amount: totalAmountNumber,
    referenceId: trade.id,
    description: `${order.side} ${fillQuantity} ${order.stock.symbol} @ Rs. ${executionPrice.toFixed(2)}`,
    lockedAccount,
  });

  await updateHoldingForTrade(tx, {
    userId: order.userId,
    stockId: order.stockId,
    symbol: order.stock.symbol,
    side: order.side,
    fillQuantity,
    executionPrice,
  });

  const previousFilled = order.filledQuantity;
  const newFilledQuantity = previousFilled + fillQuantity;
  const previousAvg = order.averageFillPrice
    ? new Prisma.Decimal(order.averageFillPrice)
    : new Prisma.Decimal(0);
  const weightedAvgFillPrice =
    previousFilled > 0
      ? previousAvg
          .mul(previousFilled)
          .plus(executionPrice.mul(fillQuantity))
          .div(newFilledQuantity)
          .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP)
      : new Prisma.Decimal(executionPrice.toFixed(4));

  const updatedOrder = await tx.order.update({
    where: { id: order.id },
    data: {
      filledQuantity: newFilledQuantity,
      averageFillPrice: weightedAvgFillPrice,
      status: OrderStatus.FILLED,
    },
    include: {
      stock: {
        select: {
          id: true,
          symbol: true,
          name: true,
          sector: true,
          currentPrice: true,
          isActive: true,
        },
      },
    },
  });

  await tx.stock.update({
    where: { id: order.stockId },
    data: {
      volume: { increment: BigInt(fillQuantity) },
    },
  });

  const accountBalance = new Prisma.Decimal(
    mutation.account.balance.toFixed(2)
  );

  const finalTrade = {
    ...trade,
    order: {
      ...trade.order,
      status: updatedOrder.status,
    },
  };

  return {
    order: updatedOrder,
    trade: formatTradeDto(finalTrade),
    accountBalance,
  };
}

/**
 * Evaluates and executes any resting OPEN/PARTIAL LIMIT orders for a stock whose
 * limit price has been reached by the stock's current simulated market price.
 * Used when simulated prices update (Step 9+) or on manual matching sweeps.
 */
export async function matchOpenLimitOrdersForStock(stockId: string) {
  const stock = await prisma.stock.findUnique({
    where: { id: stockId },
    select: { id: true, symbol: true, currentPrice: true, isActive: true },
  });

  if (!stock || !stock.isActive) {
    return {
      matchedCount: 0,
      rejectedCount: 0,
      trades: [] as ReturnType<typeof formatTradeDto>[],
      rejectedOrderIds: [] as string[],
    };
  }

  const marketSetting = await prisma.marketSetting.findUnique({
    where: { id: 1 },
  });
  if (marketSetting && !marketSetting.isMarketOpen) {
    return {
      matchedCount: 0,
      rejectedCount: 0,
      trades: [] as ReturnType<typeof formatTradeDto>[],
      rejectedOrderIds: [] as string[],
    };
  }

  const openOrders = await prisma.order.findMany({
    where: {
      stockId: stock.id,
      orderType: OrderType.LIMIT,
      status: { in: [OrderStatus.OPEN, OrderStatus.PARTIAL] },
    },
    orderBy: { createdAt: "asc" },
  });

  const trades: ReturnType<typeof formatTradeDto>[] = [];
  const rejectedOrderIds: string[] = [];
  let matchedCount = 0;
  let rejectedCount = 0;

  for (const candidate of openOrders) {
    if (
      !isOrderImmediatelyExecutable(
        candidate.orderType,
        candidate.side,
        stock.currentPrice,
        candidate.limitPrice
      )
    ) {
      continue;
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const lockedAccounts = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT id, balance, currency
          FROM accounts
          WHERE user_id = ${candidate.userId}
          FOR UPDATE
        `;
        const lockedAccount = lockedAccounts[0];
        if (!lockedAccount) {
          return null;
        }

        const currentMarket = await tx.marketSetting.findUnique({
          where: { id: 1 },
        });
        if (currentMarket && !currentMarket.isMarketOpen) {
          return null;
        }

        const freshOrder = await tx.order.findUnique({
          where: { id: candidate.id },
          include: {
            stock: {
              select: {
                id: true,
                symbol: true,
                name: true,
                sector: true,
                currentPrice: true,
                isActive: true,
              },
            },
          },
        });

        if (
          !freshOrder ||
          !freshOrder.stock.isActive ||
          (freshOrder.status !== OrderStatus.OPEN &&
            freshOrder.status !== OrderStatus.PARTIAL)
        ) {
          return null;
        }

        if (
          !isOrderImmediatelyExecutable(
            freshOrder.orderType,
            freshOrder.side,
            freshOrder.stock.currentPrice,
            freshOrder.limitPrice
          )
        ) {
          return null;
        }

        return executeOrderInTransaction(
          tx,
          freshOrder.id,
          lockedAccount,
          freshOrder
        );
      }, INTERACTIVE_TRANSACTION_OPTIONS);

      if (result) {
        matchedCount += 1;
        trades.push(result.trade);
      }
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 400) {
        const updated = await prisma.order.updateMany({
          where: {
            id: candidate.id,
            status: { in: [OrderStatus.OPEN, OrderStatus.PARTIAL] },
          },
          data: {
            status: OrderStatus.REJECTED,
            rejectionReason: err.message,
          },
        });
        if (updated.count > 0) {
          rejectedOrderIds.push(candidate.id);
          rejectedCount += 1;
        }
      } else {
        throw err;
      }
    }
  }

  return { matchedCount, rejectedCount, trades, rejectedOrderIds };
}

/**
 * Lists paginated executed trades for the authenticated user plus aggregate summary.
 */
export async function listUserTrades(userId: string, options: ListTradesOptions) {
  const { page, limit, side, symbol } = options;
  const normalizedSymbol = symbol?.trim().toUpperCase();

  const where: Prisma.TradeWhereInput = {
    userId,
    ...(side ? { side } : {}),
    ...(normalizedSymbol ? { stock: { symbol: normalizedSymbol } } : {}),
  };

  const [total, rows, grouped] = await Promise.all([
    prisma.trade.count({ where }),
    prisma.trade.findMany({
      where,
      include: {
        stock: {
          select: { symbol: true, name: true, sector: true },
        },
        order: {
          select: { orderType: true, status: true, limitPrice: true },
        },
      },
      orderBy: { executedAt: "desc" },
      ...getPaginationBounds(page, limit),
    }),
    prisma.trade.groupBy({
      by: ["side"],
      where: { userId },
      _sum: { quantity: true, totalAmount: true },
      _count: { _all: true },
    }),
  ]);

  let totalTrades = 0;
  let totalBuyShares = 0;
  let totalSellShares = 0;
  let totalBuyValue = 0;
  let totalSellValue = 0;

  for (const row of grouped) {
    totalTrades += row._count._all;
    if (row.side === OrderSide.BUY) {
      totalBuyShares = row._sum.quantity ?? 0;
      totalBuyValue = Number(row._sum.totalAmount ?? 0);
    } else {
      totalSellShares = row._sum.quantity ?? 0;
      totalSellValue = Number(row._sum.totalAmount ?? 0);
    }
  }

  return {
    trades: rows.map(formatTradeDto),
    summary: {
      totalTrades,
      totalBuyShares,
      totalSellShares,
      totalBuyValue,
      totalSellValue,
    },
    pagination: buildPagination(page, limit, total),
  };
}

/**
 * Fetches a single executed trade owned by the authenticated user.
 */
export async function getUserTradeById(userId: string, tradeId: string) {
  const trade = await prisma.trade.findFirst({
    where: {
      id: tradeId,
      userId,
    },
    include: {
      stock: {
        select: { symbol: true, name: true, sector: true },
      },
      order: {
        select: { orderType: true, status: true, limitPrice: true },
      },
    },
  });

  if (!trade) {
    throw new AppError("Trade not found.", 404);
  }

  return { trade: formatTradeDto(trade) };
}
