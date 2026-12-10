import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  addStockToWatchlist,
  getUserWatchlist,
  removeStockFromWatchlist,
} from "../services/watchlistService";

const addWatchlistSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, "Stock symbol is required")
    .max(16, "Invalid stock symbol"),
});

export const watchlistRouter = Router();

watchlistRouter.use(requireAuth);

watchlistRouter.get(
  "/",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const items = await getUserWatchlist(req.user!.id);
      res.json({ items });
    } catch (error) {
      next(error);
    }
  }
);

watchlistRouter.post(
  "/",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { symbol } = addWatchlistSchema.parse(req.body);
      const item = await addStockToWatchlist(req.user!.id, symbol);
      res.status(201).json({ item });
    } catch (error) {
      next(error);
    }
  }
);

watchlistRouter.delete(
  "/:symbol",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const symbol = String(req.params.symbol ?? "");
      const result = await removeStockFromWatchlist(req.user!.id, symbol);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);
