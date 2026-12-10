import { TransactionType } from "@prisma/client";
import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import {
  depositVirtualFunds,
  getWalletSummary,
  getWalletTransactions,
  withdrawVirtualFunds,
} from "../services/walletService";

const transferSchema = z.object({
  amount: z.coerce
    .number({ invalid_type_error: "Amount must be a valid number" })
    .positive("Amount must be greater than zero"),
  description: z.string().trim().max(200).optional(),
});

const transactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.nativeEnum(TransactionType).optional(),
});

export const walletRouter = Router();

walletRouter.use(requireAuth);

walletRouter.get(
  "/",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const summary = await getWalletSummary(req.user!.id);
      res.json(summary);
    } catch (error) {
      next(error);
    }
  }
);

walletRouter.post(
  "/deposit",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = transferSchema.parse(req.body);
      const result = await depositVirtualFunds(
        req.user!.id,
        parsed.amount,
        parsed.description
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);

walletRouter.post(
  "/withdraw",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = transferSchema.parse(req.body);
      const result = await withdrawVirtualFunds(
        req.user!.id,
        parsed.amount,
        parsed.description
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);

walletRouter.get(
  "/transactions",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = transactionsQuerySchema.parse(req.query);
      const result = await getWalletTransactions(req.user!.id, parsed);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);
