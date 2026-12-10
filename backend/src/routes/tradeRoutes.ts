import { OrderSide } from "@prisma/client";
import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { getUserTradeById, listUserTrades } from "../services/tradingEngine";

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
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listTradesQuerySchema.parse(req.query);
      const result = await listUserTrades(req.user!.id, query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

tradeRouter.get(
  "/:id",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const tradeId = String(req.params.id ?? "");
      const result = await getUserTradeById(req.user!.id, tradeId);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);
