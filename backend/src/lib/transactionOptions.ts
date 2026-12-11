/**
 * Shared options for interactive Prisma transactions.
 *
 * Neon's pooled endpoint adds network latency, and the order/wallet flows run
 * a dozen sequential queries inside one transaction. Prisma's 5s default is
 * too short under normal load on the free tier and surfaces as P2028
 * ("Transaction already closed").
 */
export const INTERACTIVE_TRANSACTION_OPTIONS = {
  maxWait: 10_000,
  timeout: 20_000,
} as const;
