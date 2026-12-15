import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { getRedisStatus } from "./lib/redis";
import { adminRouter } from "./routes/adminRoutes";
import { authRouter, userRouter } from "./routes/authRoutes";
import { orderRouter } from "./routes/orderRoutes";
import { portfolioRouter } from "./routes/portfolioRoutes";
import { stockRouter } from "./routes/stockRoutes";
import { tradeRouter } from "./routes/tradeRoutes";
import { walletRouter } from "./routes/walletRoutes";
import { watchlistRouter } from "./routes/watchlistRoutes";
import { marketDataService } from "./services/marketData";
import { AppError } from "./utils/errors";

/**
 * Creates and configures the Express application without starting the HTTP listener,
 * making it easy to test routes in isolation.
 */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");

  // Render terminates TLS and forwards a single proxy hop. Trust only that hop
  // so req.ip and protocol come from the forwarded request, not a spoofed header.
  app.set("trust proxy", 1);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()"
    );
    next();
  });

  // FRONTEND_URL may contain one origin or a comma-separated allowlist.
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }

        callback(null, env.frontendOrigins.includes(origin.replace(/\/+$/, "")));
      },
      credentials: true,
    })
  );
  app.use(express.json());

  app.get("/api/health", async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: "ok",
        service: "psx-simulator-backend",
        database: "connected",
        redis: getRedisStatus(),
        mode: "simulation",
        disclaimer:
          "Academic stock trading simulator. All balances are virtual and all prices are simulated.",
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Health check database error:", error);
      res.status(503).json({
        status: "degraded",
        service: "psx-simulator-backend",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get(
    "/api/market/preview",
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const overview = await marketDataService.getMarketOverview();
        res.json(overview);
      } catch (error) {
        next(error);
      }
    }
  );

  app.use("/api/auth", authRouter);
  app.use("/api/users", userRouter);
  app.use("/api/wallet", walletRouter);
  app.use("/api/stocks", stockRouter);
  app.use("/api/watchlist", watchlistRouter);
  app.use("/api/orders", orderRouter);
  app.use("/api/trades", tradeRouter);
  app.use("/api/portfolio", portfolioRouter);
  app.use("/api/admin", adminRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Route not found" });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: err.issues[0]?.message ?? "Validation error",
        issues: err.issues,
      });
      return;
    }

    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: err.message,
        ...(err.code ? { code: err.code } : {}),
      });
      return;
    }

    // body-parser / Express client errors (malformed JSON, oversized payload)
    // carry an HTTP 4xx status and must not be reported as 500 server faults.
    const maybeHttpError = err as Error & {
      status?: number;
      statusCode?: number;
      type?: string;
    };
    const httpStatus = maybeHttpError.status ?? maybeHttpError.statusCode;
    if (
      typeof httpStatus === "number" &&
      httpStatus >= 400 &&
      httpStatus < 500
    ) {
      const message =
        maybeHttpError.type === "entity.parse.failed"
          ? "Malformed JSON payload."
          : maybeHttpError.type === "entity.too.large"
          ? "Request payload is too large."
          : "Invalid request.";
      res.status(httpStatus).json({ error: message });
      return;
    }

    console.error("Unhandled server error:", err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
