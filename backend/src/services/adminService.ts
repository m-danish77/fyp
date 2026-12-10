import {
  OrderSide,
  OrderStatus,
  PriceTimeframe,
  Prisma,
  TransactionType,
  UserRole,
} from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../utils/errors";
import { invalidateMarketCache } from "./marketCache";
import { formatStockQuote, marketDataService } from "./marketData";
import { buildSimulatedIndices } from "./marketSimulator";
import { cancelUserOrder, formatOrderDto } from "./orderService";
import { getPortfolioSummary } from "./portfolioService";
import { realtimeBus } from "./realtimeEvents";
import { formatTradeDto, matchOpenLimitOrdersForStock } from "./tradingEngine";

export interface AdminUsersQuery {
  page: number;
  limit: number;
  search?: string;
  role?: UserRole;
  isActive?: boolean;
}

export interface AdminStocksQuery {
  search?: string;
  sector?: string;
  isActive?: boolean;
}

export interface AdminOrdersQuery {
  page: number;
  limit: number;
  status?: OrderStatus;
  side?: OrderSide;
  symbol?: string;
  search?: string;
}

export interface AdminTradesQuery {
  page: number;
  limit: number;
  side?: OrderSide;
  symbol?: string;
  search?: string;
}

export interface AdminTransactionsQuery {
  page: number;
  limit: number;
  type?: TransactionType;
  userId?: string;
  search?: string;
}

export interface CreateAdminStockInput {
  symbol: string;
  name: string;
  sector: string;
  currentPrice: number;
  previousClose?: number;
  openPrice?: number;
  highPrice?: number;
  lowPrice?: number;
  volume?: number;
  isActive?: boolean;
}

export interface UpdateAdminStockInput {
  name?: string;
  sector?: string;
  currentPrice?: number;
  previousClose?: number;
  isActive?: boolean;
}

function getDayBucketUtc(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function toDecimal2(value: number): Prisma.Decimal {
  return new Prisma.Decimal((Math.round(value * 100) / 100).toFixed(2));
}

async function broadcastCurrentMarketSnapshot() {
  const [setting, quotes] = await Promise.all([
    prisma.marketSetting.findUnique({ where: { id: 1 } }),
    marketDataService.listStocks(),
  ]);

  const marketStatus =
    setting?.isMarketOpen === false ? "SIMULATED_CLOSED" : "SIMULATED_OPEN";

  realtimeBus.emitMarketTicks({
    type: "market:ticks",
    marketStatus,
    indices: buildSimulatedIndices(quotes),
    quotes,
    timestamp: new Date().toISOString(),
  });

  return {
    isMarketOpen: setting?.isMarketOpen ?? true,
    mode: setting?.mode ?? "SIMULATION",
    updatedAt: (setting?.updatedAt ?? new Date()).toISOString(),
  };
}

/**
 * Returns aggregate administrative telemetry across users, stocks, orders,
 * trades, wallet transactions, and simulated market status.
 */
export async function getAdminOverview() {
  const [
    totalUsers,
    activeUsers,
    adminUsers,
    totalStocks,
    activeStocks,
    totalOrders,
    openOrders,
    filledOrders,
    tradeAgg,
    totalTransactions,
    marketSetting,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { role: UserRole.ADMIN } }),
    prisma.stock.count(),
    prisma.stock.count({ where: { isActive: true } }),
    prisma.order.count(),
    prisma.order.count({
      where: {
        status: {
          in: [OrderStatus.PENDING, OrderStatus.OPEN, OrderStatus.PARTIAL],
        },
      },
    }),
    prisma.order.count({ where: { status: OrderStatus.FILLED } }),
    prisma.trade.aggregate({
      _count: { _all: true },
      _sum: { totalAmount: true, quantity: true },
    }),
    prisma.transaction.count(),
    prisma.marketSetting.findUnique({ where: { id: 1 } }),
  ]);

  return {
    users: {
      total: totalUsers,
      active: activeUsers,
      inactive: totalUsers - activeUsers,
      admins: adminUsers,
    },
    stocks: {
      total: totalStocks,
      active: activeStocks,
      inactive: totalStocks - activeStocks,
    },
    orders: {
      total: totalOrders,
      open: openOrders,
      filled: filledOrders,
    },
    trades: {
      total: tradeAgg._count._all,
      totalVolumeShares: tradeAgg._sum.quantity ?? 0,
      totalVolumePkr: Number(tradeAgg._sum.totalAmount ?? 0),
    },
    transactions: {
      total: totalTransactions,
    },
    market: {
      isMarketOpen: marketSetting?.isMarketOpen ?? true,
      mode: marketSetting?.mode ?? "SIMULATION",
      updatedAt: (marketSetting?.updatedAt ?? new Date()).toISOString(),
    },
  };
}

/**
 * Lists users with virtual wallet balances and trading activity counts.
 */
export async function listAdminUsers(options: AdminUsersQuery) {
  const { page, limit, search, role, isActive } = options;
  const trimmedSearch = search?.trim();

  const where: Prisma.UserWhereInput = {
    ...(role ? { role } : {}),
    ...(isActive !== undefined ? { isActive } : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { email: { contains: trimmedSearch, mode: "insensitive" } },
            { fullName: { contains: trimmedSearch, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        account: {
          select: {
            balance: true,
            currency: true,
          },
        },
        _count: {
          select: {
            orders: true,
            trades: true,
            holdings: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    users: rows.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
      balance: Number(u.account?.balance ?? 0),
      currency: u.account?.currency ?? "PKR",
      ordersCount: u._count.orders,
      tradesCount: u._count.trades,
      holdingsCount: u._count.holdings,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Updates a user's active status or role while preventing an admin from
 * deactivating or demoting their own account.
 */
export async function updateAdminUser(
  adminUserId: string,
  targetUserId: string,
  input: { isActive?: boolean; role?: UserRole }
) {
  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, role: true, isActive: true },
  });

  if (!existing) {
    throw new AppError("User not found.", 404);
  }

  if (adminUserId === targetUserId) {
    if (input.isActive === false) {
      throw new AppError(
        "Administrators cannot deactivate their own active account.",
        400
      );
    }
    if (input.role && input.role !== UserRole.ADMIN) {
      throw new AppError(
        "Administrators cannot remove their own ADMIN role.",
        400
      );
    }
  }

  const updated = await prisma.user.update({
    where: { id: targetUserId },
    data: {
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      role: true,
      isActive: true,
      createdAt: true,
      account: {
        select: {
          balance: true,
          currency: true,
        },
      },
      _count: {
        select: {
          orders: true,
          trades: true,
          holdings: true,
        },
      },
    },
  });

  return {
    user: {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      phone: updated.phone,
      role: updated.role,
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
      balance: Number(updated.account?.balance ?? 0),
      currency: updated.account?.currency ?? "PKR",
      ordersCount: updated._count.orders,
      tradesCount: updated._count.trades,
      holdingsCount: updated._count.holdings,
    },
  };
}

/**
 * Lists all simulated stock instruments (including inactive stocks) for admin management.
 */
export async function listAdminStocks(options: AdminStocksQuery) {
  const search = options.search?.trim();
  const sector = options.sector?.trim();

  const where: Prisma.StockWhereInput = {
    ...(options.isActive !== undefined ? { isActive: options.isActive } : {}),
    ...(sector && sector !== "ALL" ? { sector } : {}),
    ...(search
      ? {
          OR: [
            { symbol: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
            { sector: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [stocks, sectorRows] = await Promise.all([
    prisma.stock.findMany({
      where,
      orderBy: { symbol: "asc" },
    }),
    prisma.stock.findMany({
      distinct: ["sector"],
      select: { sector: true },
      orderBy: { sector: "asc" },
    }),
  ]);

  return {
    stocks: stocks.map(formatStockQuote),
    sectors: sectorRows.map((s) => s.sector),
  };
}

/**
 * Creates a new simulated PSX equity instrument, seeds today's daily candle,
 * clears Redis market caches, and notifies connected WebSocket clients.
 */
export async function createAdminStock(input: CreateAdminStockInput) {
  const symbol = input.symbol.trim().toUpperCase();

  const existing = await prisma.stock.findUnique({
    where: { symbol },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(`Stock symbol '${symbol}' already exists.`, 409);
  }

  const currentPrice = input.currentPrice;
  const previousClose = input.previousClose ?? currentPrice;
  const openPrice = input.openPrice ?? previousClose;
  const highPrice = Math.max(
    input.highPrice ?? Math.max(currentPrice, openPrice),
    currentPrice,
    openPrice
  );
  const lowPrice = Math.min(
    input.lowPrice ?? Math.min(currentPrice, openPrice),
    currentPrice,
    openPrice
  );
  const volume = BigInt(Math.max(0, Math.round(input.volume ?? 100000)));
  const d1Bucket = getDayBucketUtc(new Date());

  const created = await prisma.$transaction(async (tx) => {
    const stock = await tx.stock.create({
      data: {
        symbol,
        name: input.name.trim(),
        sector: input.sector.trim(),
        currentPrice: toDecimal2(currentPrice),
        previousClose: toDecimal2(previousClose),
        openPrice: toDecimal2(openPrice),
        highPrice: toDecimal2(highPrice),
        lowPrice: toDecimal2(lowPrice),
        volume,
        isActive: input.isActive ?? true,
        isSimulated: true,
      },
    });

    await tx.priceHistory.create({
      data: {
        stockId: stock.id,
        timeframe: PriceTimeframe.D1,
        open: stock.openPrice,
        high: stock.highPrice,
        low: stock.lowPrice,
        close: stock.currentPrice,
        volume: stock.volume,
        recordedAt: d1Bucket,
      },
    });

    return stock;
  });

  await invalidateMarketCache([created.symbol]);
  await broadcastCurrentMarketSnapshot();

  return { stock: formatStockQuote(created) };
}

/**
 * Updates stock metadata, simulated price, or active status, invalidates Redis cache,
 * evaluates resting LIMIT orders if price moved, and emits real-time updates.
 */
export async function updateAdminStock(
  stockId: string,
  input: UpdateAdminStockInput
) {
  const existing = await prisma.stock.findUnique({
    where: { id: stockId },
  });

  if (!existing) {
    throw new AppError("Stock not found.", 404);
  }

  const nextPrice =
    input.currentPrice !== undefined
      ? input.currentPrice
      : Number(existing.currentPrice);
  const nextPrevClose =
    input.previousClose !== undefined
      ? input.previousClose
      : Number(existing.previousClose);
  const nextHigh = Math.max(Number(existing.highPrice), nextPrice);
  const nextLow = Math.min(Number(existing.lowPrice), nextPrice);
  const d1Bucket = getDayBucketUtc(new Date());

  const updated = await prisma.$transaction(async (tx) => {
    const stock = await tx.stock.update({
      where: { id: stockId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.sector !== undefined ? { sector: input.sector.trim() } : {}),
        ...(input.currentPrice !== undefined
          ? {
              currentPrice: toDecimal2(nextPrice),
              highPrice: toDecimal2(nextHigh),
              lowPrice: toDecimal2(nextLow),
            }
          : {}),
        ...(input.previousClose !== undefined
          ? { previousClose: toDecimal2(nextPrevClose) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    if (input.currentPrice !== undefined) {
      await tx.priceHistory.upsert({
        where: {
          stockId_timeframe_recordedAt: {
            stockId: stock.id,
            timeframe: PriceTimeframe.D1,
            recordedAt: d1Bucket,
          },
        },
        update: {
          high: stock.highPrice,
          low: stock.lowPrice,
          close: stock.currentPrice,
        },
        create: {
          stockId: stock.id,
          timeframe: PriceTimeframe.D1,
          open: stock.openPrice,
          high: stock.highPrice,
          low: stock.lowPrice,
          close: stock.currentPrice,
          volume: stock.volume,
          recordedAt: d1Bucket,
        },
      });
    }

    return stock;
  });

  await invalidateMarketCache([updated.symbol]);

  let matchedOrdersCount = 0;
  if (input.currentPrice !== undefined && updated.isActive) {
    const matchRes = await matchOpenLimitOrdersForStock(updated.id);
    matchedOrdersCount = matchRes.matchedCount;
    const affectedUsers = new Set<string>();
    const nowIso = new Date().toISOString();

    for (const trade of matchRes.trades) {
      const orderRow = await prisma.order.findUnique({
        where: { id: trade.orderId },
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
      if (!orderRow) continue;
      affectedUsers.add(orderRow.userId);
      realtimeBus.emitUserOrderUpdate({
        type: "order:updated",
        userId: orderRow.userId,
        order: formatOrderDto(orderRow),
        trade,
        timestamp: nowIso,
      });
    }

    for (const userId of affectedUsers) {
      const portfolio = await getPortfolioSummary(userId);
      realtimeBus.emitUserPortfolioUpdate({
        type: "portfolio:updated",
        userId,
        summary: portfolio.summary,
        holdings: portfolio.holdings,
        timestamp: nowIso,
      });
    }
  }

  await broadcastCurrentMarketSnapshot();

  return {
    stock: formatStockQuote(updated),
    matchedOrdersCount,
  };
}

export async function getMarketStatus() {
  const setting = await prisma.marketSetting.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      isMarketOpen: true,
      mode: "SIMULATION",
    },
  });

  return {
    isMarketOpen: setting.isMarketOpen,
    mode: setting.mode,
    updatedAt: setting.updatedAt.toISOString(),
  };
}

export async function updateMarketStatus(input: {
  isMarketOpen: boolean;
  mode?: string;
}) {
  await prisma.marketSetting.upsert({
    where: { id: 1 },
    update: {
      isMarketOpen: input.isMarketOpen,
      ...(input.mode ? { mode: input.mode.trim().toUpperCase() } : {}),
    },
    create: {
      id: 1,
      isMarketOpen: input.isMarketOpen,
      mode: input.mode?.trim().toUpperCase() ?? "SIMULATION",
    },
  });

  await invalidateMarketCache();
  return broadcastCurrentMarketSnapshot();
}

/**
 * Lists orders across all users with filter support for admin monitoring.
 */
export async function listAdminOrders(options: AdminOrdersQuery) {
  const { page, limit, status, side, symbol, search } = options;
  const normalizedSymbol = symbol?.trim().toUpperCase();
  const trimmedSearch = search?.trim();

  const where: Prisma.OrderWhereInput = {
    ...(status ? { status } : {}),
    ...(side ? { side } : {}),
    ...(normalizedSymbol ? { stock: { symbol: normalizedSymbol } } : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { user: { email: { contains: trimmedSearch, mode: "insensitive" } } },
            {
              user: {
                fullName: { contains: trimmedSearch, mode: "insensitive" },
              },
            },
            { stock: { symbol: { contains: trimmedSearch, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: {
        user: {
          select: { id: true, email: true, fullName: true },
        },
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
  ]);

  return {
    orders: rows.map((row) => ({
      ...formatOrderDto(row),
      user: row.user,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Allows an administrator to cancel a resting OPEN or PENDING order on behalf of a user.
 */
export async function cancelAdminOrder(orderId: string) {
  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true },
  });

  if (!existing) {
    throw new AppError("Order not found.", 404);
  }

  const result = await cancelUserOrder(existing.userId, existing.id);
  const timestamp = new Date().toISOString();

  realtimeBus.emitUserOrderUpdate({
    type: "order:updated",
    userId: existing.userId,
    order: result.order,
    trade: null,
    buyingPower: result.buyingPower,
    timestamp,
  });

  const portfolio = await getPortfolioSummary(existing.userId);
  realtimeBus.emitUserPortfolioUpdate({
    type: "portfolio:updated",
    userId: existing.userId,
    summary: portfolio.summary,
    holdings: portfolio.holdings,
    timestamp,
  });

  return result;
}

/**
 * Lists executed trades across the entire platform for administrative audit.
 */
export async function listAdminTrades(options: AdminTradesQuery) {
  const { page, limit, side, symbol, search } = options;
  const normalizedSymbol = symbol?.trim().toUpperCase();
  const trimmedSearch = search?.trim();

  const where: Prisma.TradeWhereInput = {
    ...(side ? { side } : {}),
    ...(normalizedSymbol ? { stock: { symbol: normalizedSymbol } } : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { user: { email: { contains: trimmedSearch, mode: "insensitive" } } },
            {
              user: {
                fullName: { contains: trimmedSearch, mode: "insensitive" },
              },
            },
            { stock: { symbol: { contains: trimmedSearch, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.trade.count({ where }),
    prisma.trade.findMany({
      where,
      include: {
        user: {
          select: { id: true, email: true, fullName: true },
        },
        stock: {
          select: { symbol: true, name: true, sector: true },
        },
        order: {
          select: { orderType: true, status: true, limitPrice: true },
        },
      },
      orderBy: { executedAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    trades: rows.map((row) => ({
      ...formatTradeDto(row),
      user: row.user,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Lists virtual wallet ledger transactions across all users for administrative audit.
 */
export async function listAdminTransactions(options: AdminTransactionsQuery) {
  const { page, limit, type, userId, search } = options;
  const trimmedSearch = search?.trim();

  const where: Prisma.TransactionWhereInput = {
    ...(type ? { type } : {}),
    ...(userId ? { userId } : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { user: { email: { contains: trimmedSearch, mode: "insensitive" } } },
            {
              user: {
                fullName: { contains: trimmedSearch, mode: "insensitive" },
              },
            },
            { description: { contains: trimmedSearch, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      include: {
        user: {
          select: { id: true, email: true, fullName: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    transactions: rows.map((tx) => ({
      id: tx.id,
      userId: tx.userId,
      user: tx.user,
      type: tx.type,
      amount: Number(tx.amount),
      balanceBefore: Number(tx.balanceBefore),
      balanceAfter: Number(tx.balanceAfter),
      referenceId: tx.referenceId,
      description: tx.description,
      createdAt: tx.createdAt.toISOString(),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
