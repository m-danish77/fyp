import { OrderSide, OrderStatus, OrderType } from "@prisma/client";
import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  cancelUserOrder,
  getOrderAvailabilityForSymbol,
  getUserOrderById,
  listUserOrders,
  placeOrder,
} from "../services/orderService";
import { getPortfolioSummary } from "../services/portfolioService";
import { realtimeBus } from "../services/realtimeEvents";

async function publishOrderAndPortfolioEvents(
  userId: string,
  result: { order: unknown; trade?: unknown; buyingPower: unknown }
) {
  const timestamp = new Date().toISOString();
  realtimeBus.emitUserOrderUpdate({
    type: "order:updated",
    userId,
    order: result.order,
    trade: result.trade ?? null,
    buyingPower: result.buyingPower,
    timestamp,
  });

  const portfolio = await getPortfolioSummary(userId);
  realtimeBus.emitUserPortfolioUpdate({
    type: "portfolio:updated",
    userId,
    summary: portfolio.summary,
    holdings: portfolio.holdings,
    timestamp,
  });
}

const createOrderSchema = z
  .object({
    symbol: z
      .string()
      .trim()
      .min(1, "Stock symbol is required")
      .max(16, "Invalid stock symbol"),
    side: z.nativeEnum(OrderSide),
    orderType: z.nativeEnum(OrderType),
    quantity: z.coerce
      .number({ invalid_type_error: "Quantity must be a valid integer" })
      .int("Quantity must be a whole number of shares")
      .min(1, "Quantity must be at least 1 share")
      .max(1_000_000, "Single order quantity cannot exceed 1,000,000 shares"),
    limitPrice: z.coerce
      .number({ invalid_type_error: "Limit price must be a valid number" })
      .positive("Limit price must be greater than zero")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (
      data.orderType === OrderType.LIMIT &&
      (data.limitPrice === undefined || data.limitPrice === null)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["limitPrice"],
        message: "Limit price is required for LIMIT orders",
      });
    }
  });

const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(OrderStatus).optional(),
  side: z.nativeEnum(OrderSide).optional(),
  symbol: z.string().trim().max(16).optional(),
});

export const orderRouter = Router();

orderRouter.use(requireAuth);

orderRouter.get(
  "/",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listOrdersQuerySchema.parse(req.query);
      const result = await listUserOrders(req.user!.id, query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

orderRouter.get(
  "/availability/:symbol",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const symbol = String(req.params.symbol ?? "");
      const result = await getOrderAvailabilityForSymbol(req.user!.id, symbol);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

orderRouter.get(
  "/:id",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orderId = String(req.params.id ?? "");
      const result = await getUserOrderById(req.user!.id, orderId);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

orderRouter.post(
  "/",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = createOrderSchema.parse(req.body);
      const result = await placeOrder(req.user!.id, parsed);
      void publishOrderAndPortfolioEvents(req.user!.id, result).catch((err) => {
        console.error("[WS Order Broadcast Error]", err);
      });
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);

orderRouter.delete(
  "/:id",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orderId = String(req.params.id ?? "");
      const result = await cancelUserOrder(req.user!.id, orderId);
      void publishOrderAndPortfolioEvents(req.user!.id, result).catch((err) => {
        console.error("[WS Cancel Broadcast Error]", err);
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);
