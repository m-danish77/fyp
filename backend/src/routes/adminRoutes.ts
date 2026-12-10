import {
  OrderSide,
  OrderStatus,
  TransactionType,
  UserRole,
} from "@prisma/client";
import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import {
  AuthenticatedRequest,
  requireAdmin,
  requireAuth,
} from "../middleware/auth";
import {
  cancelAdminOrder,
  createAdminStock,
  getAdminOverview,
  getMarketStatus,
  listAdminOrders,
  listAdminStocks,
  listAdminTrades,
  listAdminTransactions,
  listAdminUsers,
  updateAdminStock,
  updateAdminUser,
  updateMarketStatus,
} from "../services/adminService";
import { runMarketSimulationTick } from "../services/marketSimulator";

const booleanQueryParam = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .optional();

const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: z.nativeEnum(UserRole).optional(),
  isActive: booleanQueryParam,
});

const updateUserSchema = z
  .object({
    isActive: z.boolean().optional(),
    role: z.nativeEnum(UserRole).optional(),
  })
  .refine((data) => data.isActive !== undefined || data.role !== undefined, {
    message: "Provide at least one field to update (isActive or role).",
  });

const listStocksQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  sector: z.string().trim().max(80).optional(),
  isActive: booleanQueryParam,
});

const createStockSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(2, "Symbol must be at least 2 characters")
    .max(12, "Symbol cannot exceed 12 characters")
    .regex(/^[A-Za-z0-9.-]+$/, "Symbol may only contain letters, digits, . or -"),
  name: z.string().trim().min(2, "Company name is required").max(120),
  sector: z.string().trim().min(2, "Sector is required").max(80),
  currentPrice: z.coerce
    .number()
    .positive("Current price must be greater than zero")
    .max(1_000_000),
  previousClose: z.coerce.number().positive().max(1_000_000).optional(),
  openPrice: z.coerce.number().positive().max(1_000_000).optional(),
  highPrice: z.coerce.number().positive().max(1_000_000).optional(),
  lowPrice: z.coerce.number().positive().max(1_000_000).optional(),
  volume: z.coerce.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

const updateStockSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    sector: z.string().trim().min(2).max(80).optional(),
    currentPrice: z.coerce.number().positive().max(1_000_000).optional(),
    previousClose: z.coerce.number().positive().max(1_000_000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.sector !== undefined ||
      data.currentPrice !== undefined ||
      data.previousClose !== undefined ||
      data.isActive !== undefined,
    { message: "At least one stock field must be provided for update." }
  );

const updateMarketStatusSchema = z.object({
  isMarketOpen: z.boolean(),
  mode: z.string().trim().min(2).max(32).optional(),
});

const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(OrderStatus).optional(),
  side: z.nativeEnum(OrderSide).optional(),
  symbol: z.string().trim().max(16).optional(),
  search: z.string().trim().max(100).optional(),
});

const listTradesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  side: z.nativeEnum(OrderSide).optional(),
  symbol: z.string().trim().max(16).optional(),
  search: z.string().trim().max(100).optional(),
});

const listTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.nativeEnum(TransactionType).optional(),
  userId: z.string().trim().max(64).optional(),
  search: z.string().trim().max(100).optional(),
});

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get(
  "/overview",
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const overview = await getAdminOverview();
      res.json(overview);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get(
  "/users",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listUsersQuerySchema.parse(req.query);
      const result = await listAdminUsers(query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/users/:id",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const targetUserId = String(req.params.id ?? "");
      const body = updateUserSchema.parse(req.body);
      const result = await updateAdminUser(req.user!.id, targetUserId, body);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get(
  "/stocks",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listStocksQuerySchema.parse(req.query);
      const result = await listAdminStocks(query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/stocks",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const body = createStockSchema.parse(req.body);
      const result = await createAdminStock(body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/stocks/:id",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const stockId = String(req.params.id ?? "");
      const body = updateStockSchema.parse(req.body);
      const result = await updateAdminStock(stockId, body);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get(
  "/market-status",
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const status = await getMarketStatus();
      res.json(status);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.patch(
  "/market-status",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const body = updateMarketStatusSchema.parse(req.body);
      const status = await updateMarketStatus(body);
      res.json(status);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/market-tick",
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await runMarketSimulationTick();
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get(
  "/orders",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listOrdersQuerySchema.parse(req.query);
      const result = await listAdminOrders(query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.post(
  "/orders/:id/cancel",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orderId = String(req.params.id ?? "");
      const result = await cancelAdminOrder(orderId);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get(
  "/trades",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listTradesQuerySchema.parse(req.query);
      const result = await listAdminTrades(query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

adminRouter.get(
  "/transactions",
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = listTransactionsQuerySchema.parse(req.query);
      const result = await listAdminTransactions(query);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);
