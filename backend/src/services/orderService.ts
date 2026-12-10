import {
  Order,
  OrderSide,
  OrderStatus,
  OrderType,
  Prisma,
  Stock,
} from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../utils/errors";
import { marketDataService } from "./marketData";
import {
  executeOrderInTransaction,
  isOrderImmediatelyExecutable,
} from "./tradingEngine";

const MAX_ORDER_QUANTITY = 1_000_000;
const MAX_LIMIT_PRICE_PKR = 1_000_000;

const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.OPEN,
  OrderStatus.PARTIAL,
];

const CANCELLABLE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.OPEN,
];

interface LockedAccountRow {
  id: string;
  balance: Prisma.Decimal | string | number;
  currency: string;
}

export interface CreateOrderInput {
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  limitPrice?: number | null;
}

export interface ListOrdersOptions {
  page: number;
  limit: number;
  status?: OrderStatus;
  side?: OrderSide;
  symbol?: string;
}

type OrderWithStock = Order & {
  stock: Pick<Stock, "id" | "symbol" | "name" | "sector" | "currentPrice">;
};

function toDecimal2(value: number, label: string, max: number): Prisma.Decimal {
  if (!Number.isFinite(value) || value <= 0) {
    throw new AppError(`${label} must be greater than zero.`, 400);
  }

  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(value - rounded) > 1e-6) {
    throw new AppError(`${label} can have at most 2 decimal places.`, 400);
  }

  if (rounded > max) {
    throw new AppError(
      `${label} cannot exceed Rs. ${max.toLocaleString("en-PK")}.`,
      400
    );
  }

  return new Prisma.Decimal(rounded.toFixed(2));
}

function formatPKRValue(value: Prisma.Decimal | number): string {
  return Number(value).toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatOrderDto(order: OrderWithStock) {
  const remainingQuantity = Math.max(order.quantity - order.filledQuantity, 0);
  const unitPrice = order.limitPrice
    ? Number(order.limitPrice)
    : Number(order.stock.currentPrice);
  const estimatedValue = Number((unitPrice * order.quantity).toFixed(2));

  return {
    id: order.id,
    symbol: order.stock.symbol,
    stockName: order.stock.name,
    sector: order.stock.sector,
    side: order.side,
    orderType: order.orderType,
    quantity: order.quantity,
    filledQuantity: order.filledQuantity,
    remainingQuantity,
    limitPrice: order.limitPrice !== null ? Number(order.limitPrice) : null,
    currentMarketPrice: Number(order.stock.currentPrice),
    averageFillPrice:
      order.averageFillPrice !== null ? Number(order.averageFillPrice) : null,
    estimatedValue,
    status: order.status,
    rejectionReason: order.rejectionReason,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

/**
 * Computes the user's cash balance, cash reserved by active BUY orders,
 * and remaining available buying power inside an active transaction or Prisma client.
 */
export async function computeBuyingPower(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string,
  accountBalance?: Prisma.Decimal
) {
  let cashBalance = accountBalance;
  if (!cashBalance) {
    const account = await client.account.findUnique({
      where: { userId },
      select: { balance: true },
    });
    if (!account) {
      throw new AppError("Virtual wallet account not found.", 404);
    }
    cashBalance = new Prisma.Decimal(account.balance);
  }

  const activeBuyOrders = await client.order.findMany({
    where: {
      userId,
      side: OrderSide.BUY,
      status: { in: ACTIVE_ORDER_STATUSES },
    },
    include: {
      stock: {
        select: { currentPrice: true },
      },
    },
  });

  let reservedCash = new Prisma.Decimal(0);
  for (const order of activeBuyOrders) {
    const remainingQty = Math.max(order.quantity - order.filledQuantity, 0);
    if (remainingQty === 0) continue;
    const price = order.limitPrice
      ? new Prisma.Decimal(order.limitPrice)
      : new Prisma.Decimal(order.stock.currentPrice);
    reservedCash = reservedCash.plus(price.mul(remainingQty));
  }

  const availableBuyingPower = Prisma.Decimal.max(
    new Prisma.Decimal(0),
    cashBalance.minus(reservedCash)
  );

  return {
    cashBalance,
    reservedCash,
    availableBuyingPower,
  };
}

export function serializeBuyingPower(bp: {
  cashBalance: Prisma.Decimal;
  reservedCash: Prisma.Decimal;
  availableBuyingPower: Prisma.Decimal;
}) {
  return {
    cashBalance: Number(bp.cashBalance.toFixed(2)),
    reservedCash: Number(bp.reservedCash.toFixed(2)),
    availableBuyingPower: Number(bp.availableBuyingPower.toFixed(2)),
  };
}

/**
 * Computes owned and unblocked shares for a given user & stock.
 */
async function computeSellAvailability(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string,
  stockId: string
) {
  const [holding, activeSellOrders] = await Promise.all([
    client.holding.findUnique({
      where: {
        userId_stockId: { userId, stockId },
      },
      select: { quantity: true },
    }),
    client.order.findMany({
      where: {
        userId,
        stockId,
        side: OrderSide.SELL,
        status: { in: ACTIVE_ORDER_STATUSES },
      },
      select: {
        quantity: true,
        filledQuantity: true,
      },
    }),
  ]);

  const ownedShares = holding?.quantity ?? 0;
  let reservedSellShares = 0;
  for (const order of activeSellOrders) {
    reservedSellShares += Math.max(order.quantity - order.filledQuantity, 0);
  }

  const unblockedShares = Math.max(ownedShares - reservedSellShares, 0);

  return {
    ownedShares,
    reservedSellShares,
    unblockedShares,
  };
}

/**
 * Validates and submits a new simulated BUY or SELL order (MARKET or LIMIT).
 * Locks the user's account row so concurrent orders cannot double-spend
 * virtual cash or over-commit unblocked shares.
 */
export async function placeOrder(userId: string, input: CreateOrderInput) {
  const normalizedSymbol = input.symbol.trim().toUpperCase();
  if (!normalizedSymbol) {
    throw new AppError("Stock symbol is required.", 400);
  }

  if (
    !Number.isInteger(input.quantity) ||
    input.quantity <= 0 ||
    input.quantity > MAX_ORDER_QUANTITY
  ) {
    throw new AppError(
      `Quantity must be a whole number between 1 and ${MAX_ORDER_QUANTITY.toLocaleString("en-PK")}.`,
      400
    );
  }

  let limitPriceDecimal: Prisma.Decimal | null = null;
  if (input.orderType === OrderType.LIMIT) {
    if (input.limitPrice === undefined || input.limitPrice === null) {
      throw new AppError("Limit price is required for LIMIT orders.", 400);
    }
    limitPriceDecimal = toDecimal2(
      input.limitPrice,
      "Limit price",
      MAX_LIMIT_PRICE_PKR
    );
  }

  return prisma.$transaction(async (tx) => {
    const [marketSetting, stock] = await Promise.all([
      tx.marketSetting.findUnique({ where: { id: 1 } }),
      tx.stock.findUnique({ where: { symbol: normalizedSymbol } }),
    ]);

    if (marketSetting && !marketSetting.isMarketOpen) {
      throw new AppError(
        "Simulated market is currently closed. Orders cannot be placed right now.",
        400
      );
    }

    if (!stock || !stock.isActive) {
      throw new AppError(`Stock '${normalizedSymbol}' was not found.`, 404);
    }

    // Serialize all order placements/cancellations for this user to avoid races.
    const lockedAccounts = await tx.$queryRaw<LockedAccountRow[]>`
      SELECT id, balance, currency
      FROM accounts
      WHERE user_id = ${userId}
      FOR UPDATE
    `;

    const accountRow = lockedAccounts[0];
    if (!accountRow) {
      throw new AppError("Virtual wallet account not found.", 404);
    }

    const accountBalance = new Prisma.Decimal(accountRow.balance);
    const effectiveUnitPrice =
      limitPriceDecimal ?? new Prisma.Decimal(stock.currentPrice);
    const estimatedOrderTotal = effectiveUnitPrice.mul(input.quantity);

    if (input.side === OrderSide.BUY) {
      const bp = await computeBuyingPower(tx, userId, accountBalance);
      if (bp.availableBuyingPower.lessThan(estimatedOrderTotal)) {
        throw new AppError(
          `Insufficient available buying power. Required: Rs. ${formatPKRValue(
            estimatedOrderTotal
          )}, available: Rs. ${formatPKRValue(bp.availableBuyingPower)}.`,
          400
        );
      }
    } else {
      const sellAvail = await computeSellAvailability(tx, userId, stock.id);
      if (sellAvail.unblockedShares < input.quantity) {
        throw new AppError(
          `Insufficient unblocked shares of ${stock.symbol}. Available: ${sellAvail.unblockedShares}, requested: ${input.quantity}.`,
          400
        );
      }
    }

    const createdOrder = await tx.order.create({
      data: {
        userId,
        stockId: stock.id,
        side: input.side,
        orderType: input.orderType,
        quantity: input.quantity,
        filledQuantity: 0,
        limitPrice: limitPriceDecimal,
        status:
          input.orderType === OrderType.MARKET
            ? OrderStatus.PENDING
            : OrderStatus.OPEN,
      },
      include: {
        stock: {
          select: {
            id: true,
            symbol: true,
            name: true,
            sector: true,
            currentPrice: true,
          },
        },
      },
    });

    let finalOrder = createdOrder;
    let executedTrade = null;

    if (
      isOrderImmediatelyExecutable(
        createdOrder.orderType,
        createdOrder.side,
        stock.currentPrice,
        createdOrder.limitPrice
      )
    ) {
      const execution = await executeOrderInTransaction(tx, createdOrder.id);
      finalOrder = execution.order;
      executedTrade = execution.trade;
    }

    const updatedAccount = await tx.account.findUniqueOrThrow({
      where: { id: accountRow.id },
      select: { balance: true },
    });

    const updatedBp = await computeBuyingPower(
      tx,
      userId,
      new Prisma.Decimal(updatedAccount.balance)
    );

    return {
      order: formatOrderDto(finalOrder),
      trade: executedTrade,
      buyingPower: serializeBuyingPower(updatedBp),
    };
  });
}

/**
 * Lists paginated orders for the authenticated user along with buying power summary.
 */
export async function listUserOrders(userId: string, options: ListOrdersOptions) {
  const { page, limit, status, side, symbol } = options;
  const normalizedSymbol = symbol?.trim().toUpperCase();

  const where: Prisma.OrderWhereInput = {
    userId,
    ...(status ? { status } : {}),
    ...(side ? { side } : {}),
    ...(normalizedSymbol ? { stock: { symbol: normalizedSymbol } } : {}),
  };

  const [total, rows, buyingPower] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: {
        stock: {
          select: {
            id: true,
            symbol: true,
            name: true,
            sector: true,
            currentPrice: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    computeBuyingPower(prisma, userId),
  ]);

  return {
    orders: rows.map(formatOrderDto),
    buyingPower: serializeBuyingPower(buyingPower),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Fetches a single order owned by the authenticated user.
 */
export async function getUserOrderById(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId,
    },
    include: {
      stock: {
        select: {
          id: true,
          symbol: true,
          name: true,
          sector: true,
          currentPrice: true,
        },
      },
    },
  });

  if (!order) {
    throw new AppError("Order not found.", 404);
  }

  return { order: formatOrderDto(order) };
}

/**
 * Returns buying power and unblocked holdings availability for a specific stock symbol.
 */
export async function getOrderAvailabilityForSymbol(
  userId: string,
  symbol: string
) {
  const normalizedSymbol = symbol.trim().toUpperCase();
  const stock = await prisma.stock.findUnique({
    where: { symbol: normalizedSymbol },
    select: { id: true, symbol: true, isActive: true },
  });

  if (!stock || !stock.isActive) {
    throw new AppError(`Stock '${normalizedSymbol}' was not found.`, 404);
  }

  const [bp, sellAvail, marketSetting] = await Promise.all([
    computeBuyingPower(prisma, userId),
    computeSellAvailability(prisma, userId, stock.id),
    prisma.marketSetting.findUnique({ where: { id: 1 } }),
  ]);

  return {
    symbol: stock.symbol,
    isMarketOpen: marketSetting?.isMarketOpen ?? true,
    ...serializeBuyingPower(bp),
    ...sellAvail,
  };
}

/**
 * Cancels an OPEN or PENDING order owned by the authenticated user,
 * releasing any reserved virtual cash or unblocking reserved shares.
 */
export async function cancelUserOrder(userId: string, orderId: string) {
  return prisma.$transaction(async (tx) => {
    const lockedAccounts = await tx.$queryRaw<LockedAccountRow[]>`
      SELECT id, balance, currency
      FROM accounts
      WHERE user_id = ${userId}
      FOR UPDATE
    `;

    const accountRow = lockedAccounts[0];
    if (!accountRow) {
      throw new AppError("Virtual wallet account not found.", 404);
    }

    const order = await tx.order.findFirst({
      where: {
        id: orderId,
        userId,
      },
      include: {
        stock: {
          select: {
            id: true,
            symbol: true,
            name: true,
            sector: true,
            currentPrice: true,
          },
        },
      },
    });

    if (!order) {
      throw new AppError("Order not found.", 404);
    }

    if (!CANCELLABLE_ORDER_STATUSES.includes(order.status)) {
      throw new AppError(
        `Cannot cancel an order with status '${order.status}'. Only OPEN or PENDING orders can be cancelled.`,
        400
      );
    }

    const cancelled = await tx.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.CANCELLED },
      include: {
        stock: {
          select: {
            id: true,
            symbol: true,
            name: true,
            sector: true,
            currentPrice: true,
          },
        },
      },
    });

    const updatedBp = await computeBuyingPower(
      tx,
      userId,
      new Prisma.Decimal(accountRow.balance)
    );

    return {
      order: formatOrderDto(cancelled),
      buyingPower: serializeBuyingPower(updatedBp),
    };
  });
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  ordersCount: number;
  userOrdersCount: number;
  source: "LIMIT_BOOK" | "SIMULATED_DEPTH" | "MIXED";
}

function getPriceTickStep(price: number): number {
  if (price < 100) return 0.1;
  if (price < 500) return 0.25;
  return 1.0;
}

/**
 * Builds a simplified 6-level Bid/Ask order book combining resting OPEN/PARTIAL
 * user LIMIT orders in PostgreSQL with simulated market-maker liquidity around
 * the stock's current simulated price.
 */
export async function getStockOrderBook(symbol: string) {
  const quote = await marketDataService.getStockBySymbol(symbol);
  const openLimitOrders = await prisma.order.findMany({
    where: {
      stockId: quote.id,
      orderType: OrderType.LIMIT,
      status: { in: [OrderStatus.OPEN, OrderStatus.PARTIAL] },
      limitPrice: { not: null },
    },
    select: {
      side: true,
      limitPrice: true,
      quantity: true,
      filledQuantity: true,
    },
  });

  const bidMap = new Map<number, { qty: number; userCount: number }>();
  const askMap = new Map<number, { qty: number; userCount: number }>();

  for (const ord of openLimitOrders) {
    const remaining = Math.max(ord.quantity - ord.filledQuantity, 0);
    if (remaining <= 0 || ord.limitPrice === null) continue;
    const priceKey = Number(Number(ord.limitPrice).toFixed(2));
    const targetMap = ord.side === OrderSide.BUY ? bidMap : askMap;
    const prev = targetMap.get(priceKey) ?? { qty: 0, userCount: 0 };
    targetMap.set(priceKey, {
      qty: prev.qty + remaining,
      userCount: prev.userCount + 1,
    });
  }

  const tickStep = getPriceTickStep(quote.price);
  const symbolSeed = quote.symbol
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  const simulatedBids = new Map<number, number>();
  const simulatedAsks = new Map<number, number>();

  for (let level = 1; level <= 5; level++) {
    const bidPrice = Number(
      Math.max(0.05, quote.price - level * tickStep).toFixed(2)
    );
    const askPrice = Number((quote.price + level * tickStep).toFixed(2));
    const baseSize = 250 + ((symbolSeed + level * 73) % 9) * 150;
    simulatedBids.set(bidPrice, baseSize + level * 120);
    simulatedAsks.set(askPrice, baseSize + level * 110);
  }

  const allBidPrices = new Set<number>([
    ...bidMap.keys(),
    ...simulatedBids.keys(),
  ]);
  const allAskPrices = new Set<number>([
    ...askMap.keys(),
    ...simulatedAsks.keys(),
  ]);

  const bids: OrderBookLevel[] = Array.from(allBidPrices)
    .sort((a, b) => b - a)
    .slice(0, 6)
    .map((price) => {
      const userEntry = bidMap.get(price);
      const simQty = simulatedBids.get(price) ?? 0;
      const userQty = userEntry?.qty ?? 0;
      const userCount = userEntry?.userCount ?? 0;
      return {
        price,
        quantity: userQty + simQty,
        ordersCount: userCount + (simQty > 0 ? 1 : 0),
        userOrdersCount: userCount,
        source:
          userQty > 0 && simQty > 0
            ? "MIXED"
            : userQty > 0
            ? "LIMIT_BOOK"
            : "SIMULATED_DEPTH",
      };
    });

  const asks: OrderBookLevel[] = Array.from(allAskPrices)
    .sort((a, b) => a - b)
    .slice(0, 6)
    .map((price) => {
      const userEntry = askMap.get(price);
      const simQty = simulatedAsks.get(price) ?? 0;
      const userQty = userEntry?.qty ?? 0;
      const userCount = userEntry?.userCount ?? 0;
      return {
        price,
        quantity: userQty + simQty,
        ordersCount: userCount + (simQty > 0 ? 1 : 0),
        userOrdersCount: userCount,
        source:
          userQty > 0 && simQty > 0
            ? "MIXED"
            : userQty > 0
            ? "LIMIT_BOOK"
            : "SIMULATED_DEPTH",
      };
    });

  const bestBid = bids[0]?.price ?? quote.price;
  const bestAsk = asks[0]?.price ?? quote.price;

  return {
    symbol: quote.symbol,
    lastPrice: quote.price,
    spread: Number(Math.max(0, bestAsk - bestBid).toFixed(2)),
    isSimulated: true,
    openLimitOrderCount: openLimitOrders.length,
    bids,
    asks,
    updatedAt: new Date().toISOString(),
  };
}
