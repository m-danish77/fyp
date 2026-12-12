import { OrderSide } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { getUserTradeById, listUserTrades } from "../services/tradingEngine";
import { asyncHandler } from "../utils/asyncHandler";

const listTradesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  side: z.nativeEnum(OrderSide).optional(),
  symbol: z.string().trim().max(16).optional(),
});

export const tradeRouter = Router();

tradeRouter.use(requireAuth);

tradeRouter.get(
  "/",
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const query = listTradesQuerySchema.parse(req.query);
    const result = await listUserTrades(req.user!.id, query);
    res.json(result);
  })
);

tradeRouter.get(
  "/:id",
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const tradeId = String(req.params.id ?? "");
    const result = await getUserTradeById(req.user!.id, tradeId);
    res.json(result);
  })
);
