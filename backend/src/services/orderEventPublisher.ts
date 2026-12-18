import { prisma } from "../lib/prisma";
import {
  computeBuyingPower,
  formatOrderDto,
  serializeBuyingPower,
} from "./orderService";
import { getPortfolioSummary } from "./portfolioService";
import { realtimeBus } from "./realtimeEvents";
import type { formatTradeDto } from "./tradingEngine";

export interface LimitMatchBatchResult {
  trades: ReturnType<typeof formatTradeDto>[];
  rejectedOrderIds: string[];
}

const ORDER_STOCK_SELECT = {
  id: true,
  symbol: true,
  name: true,
  sector: true,
  currentPrice: true,
} as const;

/**
 * Emits user-scoped `order:updated` and `portfolio:updated` WebSocket/PubSub events
 * for both newly matched LIMIT trades and any resting LIMIT orders rejected during matching.
 */
export async function broadcastLimitMatchEvents(
  matchResult: LimitMatchBatchResult,
  timestampIso: string = new Date().toISOString()
): Promise<void> {
  const orderIds = Array.from(
    new Set([
      ...matchResult.trades.map((trade) => trade.orderId),
      ...matchResult.rejectedOrderIds,
    ])
  );
  if (orderIds.length === 0) return;

  const orderRows = await prisma.order.findMany({
    where: { id: { in: orderIds } },
    include: { stock: { select: ORDER_STOCK_SELECT } },
  });
  const ordersById = new Map(orderRows.map((row) => [row.id, row]));

  const affectedUsers = new Set<string>();
  for (const order of orderRows) {
    affectedUsers.add(order.userId);
  }
  if (affectedUsers.size === 0) return;

  const userList = Array.from(affectedUsers);
  const [buyingPowers, portfolios] = await Promise.all([
    Promise.all(
      userList.map(async (userId) => {
        const bp = await computeBuyingPower(prisma, userId);
        return [userId, serializeBuyingPower(bp)] as const;
      })
    ),
    Promise.all(
      userList.map(async (userId) => {
        const portfolio = await getPortfolioSummary(userId);
        return [userId, portfolio] as const;
      })
    ),
  ]);

  const buyingPowerByUser = new Map(buyingPowers);

  for (const trade of matchResult.trades) {
    const orderRow = ordersById.get(trade.orderId);
    if (!orderRow) continue;

    realtimeBus.emitUserOrderUpdate({
      type: "order:updated",
      userId: orderRow.userId,
      order: formatOrderDto(orderRow),
      trade,
      buyingPower: buyingPowerByUser.get(orderRow.userId),
      timestamp: timestampIso,
    });
  }

  for (const rejectedOrderId of matchResult.rejectedOrderIds) {
    const orderRow = ordersById.get(rejectedOrderId);
    if (!orderRow) continue;

    realtimeBus.emitUserOrderUpdate({
      type: "order:updated",
      userId: orderRow.userId,
      order: formatOrderDto(orderRow),
      trade: null,
      buyingPower: buyingPowerByUser.get(orderRow.userId),
      timestamp: timestampIso,
    });
  }

  for (const [userId, portfolio] of portfolios) {
    realtimeBus.emitUserPortfolioUpdate({
      type: "portfolio:updated",
      userId,
      summary: portfolio.summary,
      holdings: portfolio.holdings,
      timestamp: timestampIso,
    });
  }
}
