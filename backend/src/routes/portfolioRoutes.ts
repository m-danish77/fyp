import { NextFunction, Response, Router } from "express";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  getPortfolioHoldings,
  getPortfolioSummary,
} from "../services/portfolioService";

export const portfolioRouter = Router();

portfolioRouter.use(requireAuth);

portfolioRouter.get(
  "/summary",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await getPortfolioSummary(req.user!.id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

portfolioRouter.get(
  "/holdings",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await getPortfolioHoldings(req.user!.id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);
