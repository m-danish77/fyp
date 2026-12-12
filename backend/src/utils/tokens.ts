import { createHash, randomBytes } from "node:crypto";

/** How long a password reset link stays valid. */
export const PASSWORD_RESET_TOKEN_TTL_MINUTES = 30;
export const PASSWORD_RESET_TOKEN_TTL_MS =
  PASSWORD_RESET_TOKEN_TTL_MINUTES * 60 * 1000;

/**
 * Creates a high-entropy opaque token suitable for one-time email links.
 */
export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Hashes an opaque token before it is stored, so a database leak cannot be used
 * to redeem outstanding links.
 */
export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
