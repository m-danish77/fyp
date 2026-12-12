import { Router } from "express";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  getPortfolioHoldings,
  getPortfolioSummary,
} from "../services/portfolioService";
import { asyncHandler } from "../utils/asyncHandler";

export const portfolioRouter = Router();

portfolioRouter.use(requireAuth);

portfolioRouter.get(
  "/summary",
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const result = await getPortfolioSummary(req.user!.id);
    res.json(result);
  })
);

portfolioRouter.get(
  "/holdings",
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const result = await getPortfolioHoldings(req.user!.id);
    res.json(result);
  })
);
