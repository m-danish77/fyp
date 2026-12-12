import jwt, {
  JsonWebTokenError,
  SignOptions,
} from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import { env } from "../config/env";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export interface EmailVerificationPayload {
  sub: string;
  type: "email_verification";
}

export function signAccessToken(payload: AccessTokenPayload): string {
  const options: SignOptions = {
    expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
  };
  return jwt.sign(payload, env.jwtSecret, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.jwtSecret);

  if (typeof decoded !== "object" || decoded === null) {
    throw new JsonWebTokenError("Invalid access token.");
  }

  const payload = decoded as Record<string, unknown>;

  // Verification tokens carry a `type` and must never be accepted as access
  // tokens, and vice versa.
  if (
    payload.type !== undefined ||
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    typeof payload.role !== "string"
  ) {
    throw new JsonWebTokenError("Invalid access token.");
  }

  return payload as unknown as AccessTokenPayload;
}

export function signEmailVerificationToken(userId: string): string {
  const options: SignOptions = {
    expiresIn: env.emailVerificationExpiry as SignOptions["expiresIn"],
  };
  return jwt.sign(
    { sub: userId, type: "email_verification" },
    env.jwtSecret,
    options
  );
}

export function verifyEmailVerificationToken(
  token: string
): EmailVerificationPayload {
  const decoded = jwt.verify(token, env.jwtSecret);

  if (typeof decoded !== "object" || decoded === null) {
    throw new JsonWebTokenError("Invalid verification token.");
  }

  const payload = decoded as Record<string, unknown>;
  if (
    payload.type !== "email_verification" ||
    typeof payload.sub !== "string"
  ) {
    throw new JsonWebTokenError("Invalid verification token.");
  }

  return { sub: payload.sub, type: "email_verification" };
}
