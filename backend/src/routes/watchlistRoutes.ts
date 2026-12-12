import { Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  addStockToWatchlist,
  getUserWatchlist,
  removeStockFromWatchlist,
} from "../services/watchlistService";
import { asyncHandler } from "../utils/asyncHandler";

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
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const items = await getUserWatchlist(req.user!.id);
    res.json({ items });
  })
);

watchlistRouter.post(
  "/",
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { symbol } = addWatchlistSchema.parse(req.body);
    const item = await addStockToWatchlist(req.user!.id, symbol);
    res.status(201).json({ item });
  })
);

watchlistRouter.delete(
  "/:symbol",
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const symbol = String(req.params.symbol ?? "");
    const result = await removeStockFromWatchlist(req.user!.id, symbol);
    res.json(result);
  })
);
