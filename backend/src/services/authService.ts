import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { Prisma, TransactionType } from "@prisma/client";
import { env, isEmailConfigured } from "../config/env";
import { prisma } from "../lib/prisma";
import { INTERACTIVE_TRANSACTION_OPTIONS } from "../lib/transactionOptions";
import { invalidateCachedUser } from "../lib/userCache";
import { AppError } from "../utils/errors";
import {
  signAccessToken,
  signEmailVerificationToken,
  verifyEmailVerificationToken,
} from "../utils/jwt";
import {
  createOpaqueToken,
  hashOpaqueToken,
  PASSWORD_RESET_TOKEN_TTL_MS,
} from "../utils/tokens";
import { sendPasswordResetEmail, sendVerificationEmail } from "./emailService";
import type { GoogleProfile } from "./googleAuthService";

export const STARTING_VIRTUAL_BALANCE = new Prisma.Decimal("1000000.00");
const BCRYPT_SALT_ROUNDS = 10;
const ACCOUNT_DEACTIVATED_MESSAGE =
  "This account has been deactivated by an administrator.";

/** Shared user projection so profile-shaped responses stay consistent. */
const USER_ACCOUNT_INCLUDE = {
  account: {
    select: { id: true, balance: true, currency: true },
  },
} satisfies Prisma.UserInclude;

interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
}

interface LoginInput {
  email: string;
  password: string;
}

interface UpdateProfileInput {
  fullName: string;
}

function formatSafeUser(user: {
  id: string;
  email: string;
  fullName: string;
  role: "TRADER" | "ADMIN";
  isActive: boolean;
  createdAt: Date;
  account: { id: string; balance: Prisma.Decimal; currency: string } | null;
}) {
  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    },
    account: user.account
      ? {
          id: user.account.id,
          balance: Number(user.account.balance),
          currency: user.account.currency,
        }
      : null,
  };
}

/**
 * Creates a trader row, wallet, and initial ledger credit atomically. Shared by
 * password registration and first-time Google sign-in.
 */
async function createTraderAccount(input: {
  email: string;
  passwordHash: string;
  fullName: string;
  googleId?: string;
  isVerified?: boolean;
}) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        isVerified: input.isVerified ?? false,
        ...(input.googleId ? { googleId: input.googleId } : {}),
      },
    });

    const account = await tx.account.create({
      data: {
        userId: user.id,
        balance: STARTING_VIRTUAL_BALANCE,
        currency: "PKR",
      },
    });

    await tx.transaction.create({
      data: {
        accountId: account.id,
        userId: user.id,
        type: TransactionType.INITIAL_CREDIT,
        amount: STARTING_VIRTUAL_BALANCE,
        balanceBefore: new Prisma.Decimal("0.00"),
        balanceAfter: STARTING_VIRTUAL_BALANCE,
        description: "Starting virtual balance for PSX Simulator",
      },
    });

    return { ...user, account };
  });
}

/**
 * Signs a fresh verification token and attempts delivery. Email failures never
 * fail registration; the user can request a new link from the login page.
 */
async function sendVerificationEmailSafely(
  userId: string,
  email: string
): Promise<boolean> {
  try {
    const token = signEmailVerificationToken(userId);
    const { delivered } = await sendVerificationEmail(email, token);
    return delivered;
  } catch (error) {
    console.error(`Failed to send verification email to ${email}:`, error);
    return false;
  }
}

/**
 * Creates a new trader account along with a Rs. 1,000,000 virtual wallet and
 * initial ledger credit transaction inside a single atomic database transaction.
 */
export async function registerUser(input: RegisterInput) {
  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existing) {
    throw new AppError("An account with this email already exists.", 409);
  }

  if (env.nodeEnv === "production" && !isEmailConfigured()) {
    throw new AppError(
      "Account registration is temporarily unavailable because email delivery is not configured.",
      503
    );
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

  let created;
  try {
    created = await createTraderAccount({
      email: normalizedEmail,
      passwordHash,
      fullName: input.fullName.trim(),
    });
  } catch (error) {
    // Two concurrent registrations can pass the pre-check above; the unique
    // constraint is the real guard, so surface it as a normal conflict.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "An account with this email already exists.",
        409,
        "EMAIL_ALREADY_EXISTS"
      );
    }
    throw error;
  }

  const verificationEmailSent = await sendVerificationEmailSafely(
    created.id,
    created.email
  );

  return {
    message: verificationEmailSent
      ? "Account created. Please check your email and verify your address before signing in. If you do not see it, check your spam or junk folder."
      : "Account created, but the verification email could not be sent. Use the resend option on the login page.",
    email: created.email,
    verificationEmailSent,
    verificationExpiresIn: env.emailVerificationExpiry,
    ...formatSafeUser(created),
  };
}

/**
 * Authenticates a user by email and password and returns a JWT + safe profile.
 */
export async function loginUser(input: LoginInput) {
  const normalizedEmail = input.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: USER_ACCOUNT_INCLUDE,
  });

  if (!user) {
    throw new AppError("Invalid email or password.", 401);
  }

  // Verify the password before revealing account status so unauthenticated
  // callers cannot enumerate deactivated accounts by email address.
  const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordValid) {
    throw new AppError("Invalid email or password.", 401);
  }

  if (!user.isActive) {
    throw new AppError(ACCOUNT_DEACTIVATED_MESSAGE, 403);
  }

  if (!user.isVerified) {
    throw new AppError(
      "Please verify your email before signing in. Check your inbox for the verification link. If you do not see it, check your spam or junk folder.",
      403,
      "EMAIL_NOT_VERIFIED"
    );
  }

  const token = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });

  return {
    token,
    ...formatSafeUser(user),
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/**
 * Google-only accounts still need a password hash column value. A random,
 * unguessable hash makes password login impossible for them.
 */
function createUnusablePasswordHash(googleId: string): Promise<string> {
  return bcrypt.hash(`google:${googleId}:${randomUUID()}`, BCRYPT_SALT_ROUNDS);
}

async function linkGoogleAccount(
  existing: { id: string; isVerified: boolean; isActive: boolean },
  profile: GoogleProfile
) {
  if (!existing.isActive) {
    throw new AppError(ACCOUNT_DEACTIVATED_MESSAGE, 403);
  }

  // A Google sign-in proves ownership of the email. If the matching account was
  // never verified, it may have been pre-registered by someone else using this
  // address, so discard any password set before Google took ownership.
  try {
    const user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        googleId: profile.googleId,
        isVerified: true,
        ...(existing.isVerified
          ? {}
          : {
              passwordHash: await createUnusablePasswordHash(profile.googleId),
            }),
      },
      include: USER_ACCOUNT_INCLUDE,
    });

    invalidateCachedUser(user.id);
    return user;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        "This Google account is already linked to another user.",
        409
      );
    }
    throw error;
  }
}

/**
 * Handles the tiny race where two first-time Google sign-ins create the same
 * account at once. The unique constraint rolls back one transaction; re-reading
 * lets that request finish normally instead of returning a 500.
 */
async function resolveConcurrentGoogleSignIn(
  profile: GoogleProfile,
  normalizedEmail: string
) {
  const linked = await prisma.user.findUnique({
    where: { googleId: profile.googleId },
    include: USER_ACCOUNT_INCLUDE,
  });
  if (linked) return linked;

  const emailUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: USER_ACCOUNT_INCLUDE,
  });

  if (!emailUser) {
    throw new AppError(
      "Google sign-in could not be completed. Please try again.",
      409
    );
  }
  if (emailUser.googleId && emailUser.googleId !== profile.googleId) {
    throw new AppError(
      "This email is already linked to a different Google account.",
      409
    );
  }

  return linkGoogleAccount(emailUser, profile);
}

/**
 * Signs in with a verified Google profile. Existing password accounts are
 * linked by email after Google confirms ownership; first-time users get the
 * same virtual wallet as normal registrations.
 */
export async function loginWithGoogle(profile: GoogleProfile) {
  if (!profile.emailVerified) {
    throw new AppError(
      "Please verify the email address on your Google account before signing in.",
      400
    );
  }

  const normalizedEmail = profile.email.trim().toLowerCase();

  let user = await prisma.user.findUnique({
    where: { googleId: profile.googleId },
    include: USER_ACCOUNT_INCLUDE,
  });

  if (!user) {
    const emailUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: USER_ACCOUNT_INCLUDE,
    });

    if (emailUser) {
      if (emailUser.googleId && emailUser.googleId !== profile.googleId) {
        throw new AppError(
          "This email is already linked to a different Google account.",
          409
        );
      }
      user = await linkGoogleAccount(emailUser, profile);
    } else {
      try {
        user = await createTraderAccount({
          email: normalizedEmail,
          passwordHash: await createUnusablePasswordHash(profile.googleId),
          fullName: profile.fullName,
          googleId: profile.googleId,
          isVerified: true,
        });
      } catch (error) {
        if (!isUniqueConstraintError(error)) {
          throw error;
        }
        user = await resolveConcurrentGoogleSignIn(profile, normalizedEmail);
      }
    }
  }

  if (!user.isActive) {
    throw new AppError(ACCOUNT_DEACTIVATED_MESSAGE, 403);
  }

  // Google sign-in proves ownership of the address, so it also clears any
  // pending email verification on an existing account.
  if (!user.isVerified) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { isVerified: true },
      include: USER_ACCOUNT_INCLUDE,
    });
    invalidateCachedUser(user.id);
  }

  const token = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });

  return {
    token,
    ...formatSafeUser(user),
  };
}

/**
 * Marks a user's email address as verified using a signed link token.
 */
export async function verifyEmailToken(token: string) {
  let payload;
  try {
    payload = verifyEmailVerificationToken(token);
  } catch (error) {
    if (error instanceof Error && error.name === "TokenExpiredError") {
      throw new AppError(
        "This verification link has expired. Request a new one from the login page.",
        400
      );
    }
    throw new AppError("This verification link is invalid.", 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, isVerified: true, isActive: true },
  });

  if (!user) {
    throw new AppError("This verification link is no longer valid.", 404);
  }

  if (!user.isActive) {
    throw new AppError(ACCOUNT_DEACTIVATED_MESSAGE, 403);
  }

  if (user.isVerified) {
    return {
      message: "Email is already verified. You can sign in.",
      email: user.email,
    };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { isVerified: true },
  });
  invalidateCachedUser(user.id);

  return {
    message: "Email verified successfully. You can now sign in.",
    email: user.email,
  };
}

/**
 * Re-sends a verification link without revealing whether the email is
 * registered. Already-verified and inactive accounts are ignored.
 */
export async function resendVerificationEmail(rawEmail: string) {
  const email = rawEmail.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, isVerified: true, isActive: true },
  });

  if (user && user.isActive && !user.isVerified) {
    await sendVerificationEmailSafely(user.id, user.email);
  }

  return {
    message:
      "If an unverified account exists for that email, a new verification link has been sent. If you do not see it, check your spam or junk folder.",
  };
}

/**
 * Fetches the authenticated user's profile and virtual account summary.
 */
export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: USER_ACCOUNT_INCLUDE,
  });

  if (!user) {
    throw new AppError("User not found.", 404);
  }

  return formatSafeUser(user);
}

/**
 * Updates editable user profile fields (full name).
 */
export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput
) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      fullName: input.fullName.trim(),
    },
    include: USER_ACCOUNT_INCLUDE,
  });

  invalidateCachedUser(userId);

  return formatSafeUser(user);
}

/** Returned for every reset request so the endpoint cannot leak registered emails. */
const PASSWORD_RESET_REQUEST_MESSAGE =
  "If an account exists for that email address, a password reset link has been sent.";

/**
 * Starts an unauthenticated password reset. The response is identical whether
 * or not the email is registered, and delivery failures are only logged.
 */
export async function requestPasswordReset(rawEmail: string) {
  const email = rawEmail.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, isActive: true },
  });

  if (!user || !user.isActive) {
    return { message: PASSWORD_RESET_REQUEST_MESSAGE };
  }

  const token = createOpaqueToken();

  // Lock the user row so concurrent reset requests cannot interleave their
  // delete+create pair and leave more than the newest link redeemable.
  const createdToken = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
      // Only the newest link should be redeemable.
      await tx.passwordResetToken.deleteMany({
        where: { userId: user.id },
      });
      return tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(token),
          expiresAt: new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS),
        },
        select: { id: true },
      });
    },
    INTERACTIVE_TRANSACTION_OPTIONS
  );

  try {
    await sendPasswordResetEmail(user.email, token);
  } catch (error) {
    // Stay generic in the response, but discard only the link that never
    // arrived; a newer concurrent request may already own the user's tokens.
    console.error(
      `Failed to send password reset email to ${user.email}:`,
      error
    );
    await prisma.passwordResetToken
      .deleteMany({ where: { id: createdToken.id } })
      .catch(() => undefined);
  }

  return { message: PASSWORD_RESET_REQUEST_MESSAGE };
}

/**
 * Applies a new password using the one-time token from the reset email. Opening
 * that link proves ownership of the address, so the account is also verified.
 */
export async function resetPassword(token: string, newPassword: string) {
  const resetToken = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      user: { select: { isActive: true } },
    },
  });

  if (!resetToken) {
    throw new AppError(
      "This password reset link is invalid or has already been used.",
      400,
      "INVALID_PASSWORD_RESET_TOKEN"
    );
  }

  if (!resetToken.user.isActive) {
    await prisma.passwordResetToken.deleteMany({
      where: { id: resetToken.id },
    });
    throw new AppError(ACCOUNT_DEACTIVATED_MESSAGE, 403);
  }

  if (resetToken.expiresAt.getTime() <= Date.now()) {
    await prisma.passwordResetToken.deleteMany({
      where: { id: resetToken.id },
    });
    throw new AppError(
      "This password reset link has expired. Request a new one from the login page.",
      400,
      "EXPIRED_PASSWORD_RESET_TOKEN"
    );
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);

  await prisma.$transaction(async (tx) => {
    // Consume this exact token atomically. Two concurrent submissions of the
    // same link would otherwise both pass the read check and update the user.
    const consumed = await tx.passwordResetToken.deleteMany({
      where: { id: resetToken.id },
    });
    if (consumed.count === 0) {
      throw new AppError(
        "This password reset link is invalid or has already been used.",
        400,
        "INVALID_PASSWORD_RESET_TOKEN"
      );
    }

    await tx.user.update({
      where: { id: resetToken.userId },
      data: { passwordHash, isVerified: true },
    });
    // Any other outstanding reset links for this account are now obsolete.
    await tx.passwordResetToken.deleteMany({
      where: { userId: resetToken.userId },
    });
  });
  invalidateCachedUser(resetToken.userId);

  return {
    message:
      "Password reset successfully. You can now sign in with your new password.",
  };
}
