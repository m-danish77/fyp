import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { Prisma, TransactionType } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { invalidateCachedUser } from "../lib/userCache";
import { AppError } from "../utils/errors";
import { signAccessToken } from "../utils/jwt";
import type { GoogleProfile } from "./googleAuthService";

export const STARTING_VIRTUAL_BALANCE = new Prisma.Decimal("1000000.00");
const BCRYPT_SALT_ROUNDS = 10;

interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
}

interface LoginInput {
  email: string;
  password: string;
}

interface UpdateProfileInput {
  fullName: string;
  phone?: string | null;
}

function formatSafeUser(user: {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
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
      phone: user.phone,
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
  phone?: string | null;
  googleId?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        phone: input.phone?.trim() || null,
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

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);
  const created = await createTraderAccount({
    email: normalizedEmail,
    passwordHash,
    fullName: input.fullName.trim(),
    phone: input.phone,
  });

  const token = signAccessToken({
    sub: created.id,
    email: created.email,
    role: created.role,
  });

  return {
    token,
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
    include: {
      account: {
        select: { id: true, balance: true, currency: true },
      },
    },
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
    include: {
      account: {
        select: { id: true, balance: true, currency: true },
      },
    },
  });

  if (!user) {
    const emailUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        account: {
          select: { id: true, balance: true, currency: true },
        },
      },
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
        data: { googleId: profile.googleId },
        include: {
          account: {
            select: { id: true, balance: true, currency: true },
          },
        },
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
      });
    }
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
 * Fetches the authenticated user's profile and virtual account summary.
 */
export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      account: {
        select: { id: true, balance: true, currency: true },
      },
    },
  });

  if (!user) {
    throw new AppError("User not found.", 404);
  }

  return formatSafeUser(user);
}

/**
 * Updates editable user profile fields (full name and optional phone number).
 */
export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput
) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      fullName: input.fullName.trim(),
      phone: input.phone === undefined ? undefined : input.phone?.trim() || null,
    },
    include: {
      account: {
        select: { id: true, balance: true, currency: true },
      },
    },
  });

  invalidateCachedUser(userId);

  return formatSafeUser(user);
}

/**
 * Verifies the user's current password and updates it to a new bcrypt hash.
 */
export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });

  if (!user) {
    throw new AppError("User not found.", 404);
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError("Current password is incorrect.", 400);
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  });
}
