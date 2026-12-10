import { prisma } from "../lib/prisma";
import { AppError } from "../utils/errors";
import { formatStockQuote } from "./marketData";

/**
 * Returns the authenticated user's saved watchlist items with current simulated quotes.
 */
export async function getUserWatchlist(userId: string) {
  const rows = await prisma.watchlistItem.findMany({
    where: {
      userId,
      stock: { isActive: true },
    },
    include: { stock: true },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    addedAt: row.createdAt.toISOString(),
    stock: formatStockQuote(row.stock),
  }));
}

/**
 * Adds a stock symbol to the user's watchlist idempotently.
 */
export async function addStockToWatchlist(userId: string, symbol: string) {
  const normalized = symbol.trim().toUpperCase();
  const stock = await prisma.stock.findUnique({
    where: { symbol: normalized },
  });

  if (!stock || !stock.isActive) {
    throw new AppError(`Stock '${normalized}' was not found.`, 404);
  }

  const item = await prisma.watchlistItem.upsert({
    where: {
      userId_stockId: {
        userId,
        stockId: stock.id,
      },
    },
    update: {},
    create: {
      userId,
      stockId: stock.id,
    },
    include: { stock: true },
  });

  return {
    id: item.id,
    addedAt: item.createdAt.toISOString(),
    stock: formatStockQuote(item.stock),
  };
}

/**
 * Removes a stock symbol from the user's watchlist.
 */
export async function removeStockFromWatchlist(userId: string, symbol: string) {
  const normalized = symbol.trim().toUpperCase();
  const stock = await prisma.stock.findUnique({
    where: { symbol: normalized },
    select: { id: true, symbol: true },
  });

  if (!stock) {
    throw new AppError(`Stock '${normalized}' was not found.`, 404);
  }

  const result = await prisma.watchlistItem.deleteMany({
    where: {
      userId,
      stockId: stock.id,
    },
  });

  return {
    symbol: stock.symbol,
    removed: result.count > 0,
  };
}
