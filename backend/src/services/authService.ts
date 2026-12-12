import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { Prisma, TransactionType } from "@prisma/client";
import { env, isEmailConfigured } from "../config/env";
import { prisma } from "../lib/prisma";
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
  PASSWORD_CHANGE_TOKEN_TTL_MINUTES,
  PASSWORD_CHANGE_TOKEN_TTL_MS,
} from "../utils/tokens";
import { sendPasswordChangeEmail, sendVerificationEmail } from "./emailService";
import type { GoogleProfile } from "./googleAuthService";

export const STARTING_VIRTUAL_BALANCE = new Prisma.Decimal("1000000.00");
const BCRYPT_SALT_ROUNDS = 10;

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
      ? "Account created. Please check your email and verify your address before signing in."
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

  if (!user.isActive) {
    throw new AppError("This account has been deactivated by an administrator.", 403);
  }

  const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordValid) {
    throw new AppError("Invalid email or password.", 401);
  }

  if (!user.isVerified) {
    throw new AppError(
      "Please verify your email before signing in. Check your inbox for the verification link.",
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

      user = await prisma.user.update({
        where: { id: emailUser.id },
        data: { googleId: profile.googleId, isVerified: true },
        include: USER_ACCOUNT_INCLUDE,
      });
    } else {
      // Google-only accounts still need a password hash column value. Store a
      // random, unguessable hash so password login cannot be used for them.
      const passwordHash = await bcrypt.hash(
        `google:${profile.googleId}:${randomUUID()}`,
        BCRYPT_SALT_ROUNDS
      );

      user = await createTraderAccount({
        email: normalizedEmail,
        passwordHash,
        fullName: profile.fullName,
        googleId: profile.googleId,
        isVerified: true,
      });
    }
  }

  // A Google sign-in proves ownership of the email address, so it also clears
  // any pending email verification on an existing account.
  if (!user.isVerified) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { isVerified: true },
      include: USER_ACCOUNT_INCLUDE,
    });
    invalidateCachedUser(user.id);
  }

  if (!user.isActive) {
    throw new AppError(
      "This account has been deactivated by an administrator.",
      403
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
    throw new AppError(
      "This account has been deactivated by an administrator.",
      403
    );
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
      "If an unverified account exists for that email, a new verification link has been sent.",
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

/**
 * Validates the current password and emails a confirmation link. The password
 * is not changed until the user opens the link and confirms, which proves
 * ownership of the account's email address.
 */
export async function requestPasswordChange(
  userId: string,
  currentPassword: string,
  newPassword: string
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      isActive: true,
      isVerified: true,
    },
  });

  if (!user) {
    throw new AppError("User not found.", 404);
  }

  if (!user.isActive) {
    throw new AppError(
      "This account has been deactivated by an administrator.",
      403
    );
  }

  if (!user.isVerified) {
    throw new AppError(
      "Please verify your email before changing your password.",
      403,
      "EMAIL_NOT_VERIFIED"
    );
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError(
      "Current password is incorrect.",
      400,
      "INVALID_CURRENT_PASSWORD"
    );
  }

  if (currentPassword === newPassword) {
    throw new AppError(
      "New password must be different from the current password.",
      400,
      "PASSWORD_UNCHANGED"
    );
  }

  const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  const token = createOpaqueToken();

  await prisma.$transaction([
    // Only the newest request should be redeemable.
    prisma.passwordChangeRequest.deleteMany({ where: { userId: user.id } }),
    prisma.passwordChangeRequest.create({
      data: {
        userId: user.id,
        tokenHash: hashOpaqueToken(token),
        newPasswordHash,
        expiresAt: new Date(Date.now() + PASSWORD_CHANGE_TOKEN_TTL_MS),
      },
    }),
  ]);

  try {
    const { delivered } = await sendPasswordChangeEmail(user.email, token);

    return {
      message: delivered
        ? "Verification email sent. Open the link in your inbox to finish changing your password."
        : "Confirmation link generated, but email delivery is not configured. Check the backend console for the link.",
      email: user.email,
      emailSent: delivered,
      expiresInMinutes: PASSWORD_CHANGE_TOKEN_TTL_MINUTES,
    };
  } catch (error) {
    // The password has not changed, so discard the pending request and let the
    // user retry cleanly.
    await prisma.passwordChangeRequest
      .deleteMany({ where: { userId: user.id } })
      .catch(() => undefined);
    throw error;
  }
}

/**
 * Applies a pending password change after the user confirms the emailed link.
 */
export async function confirmPasswordChange(token: string) {
  const request = await prisma.passwordChangeRequest.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    select: {
      userId: true,
      newPasswordHash: true,
      expiresAt: true,
      user: { select: { isActive: true } },
    },
  });

  if (!request) {
    throw new AppError(
      "This password change link is invalid or has already been used.",
      400,
      "INVALID_PASSWORD_CHANGE_TOKEN"
    );
  }

  if (!request.user.isActive) {
    await prisma.passwordChangeRequest.deleteMany({
      where: { userId: request.userId },
    });
    throw new AppError(
      "This account has been deactivated by an administrator.",
      403
    );
  }

  if (request.expiresAt.getTime() <= Date.now()) {
    await prisma.passwordChangeRequest.deleteMany({
      where: { userId: request.userId },
    });
    throw new AppError(
      "This password change link has expired. Request a new one from your profile.",
      400,
      "EXPIRED_PASSWORD_CHANGE_TOKEN"
    );
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: request.userId },
      data: { passwordHash: request.newPasswordHash },
    }),
    prisma.passwordChangeRequest.deleteMany({
      where: { userId: request.userId },
    }),
  ]);

  return {
    message:
      "Password updated successfully. You can now sign in with your new password.",
  };
}
