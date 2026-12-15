import { prisma } from "../lib/prisma";
import { computeBuyingPower, formatOrderDto, serializeBuyingPower } from "./orderService";
import { getPortfolioSummary } from "./portfolioService";
import { realtimeBus } from "./realtimeEvents";
import type { formatTradeDto } from "./tradingEngine";

export interface LimitMatchBatchResult {
  trades: ReturnType<typeof formatTradeDto>[];
  rejectedOrderIds: string[];
}

/**
 * Emits user-scoped `order:updated` and `portfolio:updated` WebSocket/PubSub events
 * for both newly matched LIMIT trades and any resting LIMIT orders rejected during matching.
 */
export async function broadcastLimitMatchEvents(
  matchResult: LimitMatchBatchResult,
  timestampIso: string = new Date().toISOString()
): Promise<void> {
  const affectedUsers = new Set<string>();
  const buyingPowerByUser = new Map<
    string,
    ReturnType<typeof serializeBuyingPower>
  >();

  const stockSelect = {
    id: true,
    symbol: true,
    name: true,
    sector: true,
    currentPrice: true,
  } as const;

  async function getBuyingPower(userId: string) {
    const cached = buyingPowerByUser.get(userId);
    if (cached) return cached;
    const bp = await computeBuyingPower(prisma, userId);
    const serialized = serializeBuyingPower(bp);
    buyingPowerByUser.set(userId, serialized);
    return serialized;
  }

  for (const trade of matchResult.trades) {
    const orderRow = await prisma.order.findUnique({
      where: { id: trade.orderId },
      include: { stock: { select: stockSelect } },
    });
    if (!orderRow) continue;

    affectedUsers.add(orderRow.userId);
    realtimeBus.emitUserOrderUpdate({
      type: "order:updated",
      userId: orderRow.userId,
      order: formatOrderDto(orderRow),
      trade,
      buyingPower: await getBuyingPower(orderRow.userId),
      timestamp: timestampIso,
    });
  }

  for (const rejectedOrderId of matchResult.rejectedOrderIds) {
    const orderRow = await prisma.order.findUnique({
      where: { id: rejectedOrderId },
      include: { stock: { select: stockSelect } },
    });
    if (!orderRow) continue;

    affectedUsers.add(orderRow.userId);
    realtimeBus.emitUserOrderUpdate({
      type: "order:updated",
      userId: orderRow.userId,
      order: formatOrderDto(orderRow),
      trade: null,
      buyingPower: await getBuyingPower(orderRow.userId),
      timestamp: timestampIso,
    });
  }

  for (const userId of affectedUsers) {
    const portfolio = await getPortfolioSummary(userId);
    realtimeBus.emitUserPortfolioUpdate({
      type: "portfolio:updated",
      userId,
      summary: portfolio.summary,
      holdings: portfolio.holdings,
      timestamp: timestampIso,
    });
  }
}
