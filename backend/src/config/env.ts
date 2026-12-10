import dotenv from "dotenv";

dotenv.config();

const nodeEnv = process.env.NODE_ENV ?? "development";
const rawJwtSecret = process.env.JWT_SECRET;

if (nodeEnv === "production" && !rawJwtSecret) {
  throw new Error("JWT_SECRET environment variable must be set in production.");
}

/**
 * Validated runtime environment settings for the backend server.
 */
export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv,
  frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:3000",
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@localhost:5432/psx_simulator?schema=public",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  jwtSecret: rawJwtSecret ?? "psx-sim-dev-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  marketTickIntervalMs: Math.max(
    1000,
    Number(process.env.MARKET_TICK_INTERVAL_MS ?? 3000) || 3000
  ),
  disableMarketSimulator: process.env.DISABLE_MARKET_SIMULATOR === "true",
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
};
