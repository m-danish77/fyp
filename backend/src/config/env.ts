import dotenv from "dotenv";

dotenv.config();

const nodeEnv = process.env.NODE_ENV ?? "development";
const rawJwtSecret = process.env.JWT_SECRET;
const rawPort = Number(process.env.PORT ?? 4000);
const frontendOrigins = (process.env.FRONTEND_URL ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const appBaseUrl = (
  process.env.APP_BASE_URL?.trim() ||
  frontendOrigins[0] ||
  "http://localhost:3000"
).replace(/\/+$/, "");

if (!Number.isInteger(rawPort) || rawPort <= 0 || rawPort > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

if (nodeEnv === "production") {
  const requiredProductionEnv = [
    "DATABASE_URL",
    "DIRECT_URL",
    "JWT_SECRET",
    "FRONTEND_URL",
  ] as const;
  const missing = requiredProductionEnv.filter(
    (name) => !process.env[name]?.trim()
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required production environment variables: ${missing.join(", ")}`
    );
  }
}

/**
 * Validated runtime environment settings for the backend server.
 */
export const env = {
  port: rawPort,
  host: process.env.HOST?.trim() || "0.0.0.0",
  nodeEnv,
  /** Parsed, normalized CORS allowlist from FRONTEND_URL. */
  frontendOrigins,
  appBaseUrl,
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
  disableRedis: process.env.DISABLE_REDIS === "true",
  disableMarketSimulator: process.env.DISABLE_MARKET_SIMULATOR === "true",
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
  emailVerificationExpiry:
    process.env.VERIFICATION_TOKEN_EXPIRY?.trim() || "1h",
  gmailClientId: process.env.GMAIL_CLIENT_ID?.trim() || null,
  gmailClientSecret: process.env.GMAIL_CLIENT_SECRET?.trim() || null,
  gmailRefreshToken: process.env.GMAIL_REFRESH_TOKEN?.trim() || null,
  gmailUser: process.env.GMAIL_USER?.trim() || null,
};

/**
 * True when every Gmail API credential required to send mail is present.
 */
export function isEmailConfigured(): boolean {
  return Boolean(
    env.gmailClientId &&
      env.gmailClientSecret &&
      env.gmailRefreshToken &&
      env.gmailUser
  );
}

if (env.nodeEnv === "production" && !isEmailConfigured()) {
  console.warn(
    "[Env] Gmail credentials are not configured. New account registration will be disabled until they are set."
  );
}
