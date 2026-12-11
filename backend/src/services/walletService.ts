import { OrderSide, OrderStatus, Prisma, TransactionType } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { INTERACTIVE_TRANSACTION_OPTIONS } from "../lib/transactionOptions";
import { AppError } from "../utils/errors";

const MAX_VIRTUAL_TRANSFER_PKR = 10_000_000;

const ACTIVE_BUY_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.OPEN,
  OrderStatus.PARTIAL,
];

/**
 * Computes total virtual PKR cash currently reserved by active (PENDING/OPEN/PARTIAL)
 * BUY orders for a given user inside an active transaction or Prisma client.
 */
export async function computeReservedBuyCash(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string
): Promise<Prisma.Decimal> {
  const activeBuyOrders = await client.order.findMany({
    where: {
      userId,
      side: OrderSide.BUY,
      status: { in: ACTIVE_BUY_ORDER_STATUSES },
    },
    include: {
      stock: {
        select: { currentPrice: true },
      },
    },
  });

  let reservedCash = new Prisma.Decimal(0);
  for (const order of activeBuyOrders) {
    const remainingQty = Math.max(order.quantity - order.filledQuantity, 0);
    if (remainingQty === 0) continue;
    const price = order.limitPrice
      ? new Prisma.Decimal(order.limitPrice)
      : new Prisma.Decimal(order.stock.currentPrice);
    reservedCash = reservedCash.plus(price.mul(remainingQty));
  }

  return reservedCash;
}

export interface LockedAccountRow {
  id: string;
  balance: Prisma.Decimal | string | number;
  currency: string;
}

export interface AccountMutationInput {
  userId: string;
  type: Exclude<TransactionType, "INITIAL_CREDIT">;
  amount: number;
  referenceId?: string;
  description?: string;
  /**
   * Account row already locked with `SELECT ... FOR UPDATE` in the caller's
   * transaction. Passing it avoids a second lock/read round trip.
   */
  lockedAccount?: LockedAccountRow;
}

/**
 * Validates and converts a numeric PKR amount into a fixed 2-decimal Prisma.Decimal.
 */
export function parsePositiveCurrencyAmount(
  amount: number,
  maxAmount: number = MAX_VIRTUAL_TRANSFER_PKR
): Prisma.Decimal {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError("Amount must be greater than zero.", 400);
  }

  const rounded = Math.round(amount * 100) / 100;
  if (Math.abs(amount - rounded) > 1e-6) {
    throw new AppError("Amount can have at most 2 decimal places.", 400);
  }

  if (rounded > maxAmount) {
    throw new AppError(
      `Single transfer cannot exceed Rs. ${maxAmount.toLocaleString("en-PK")}.`,
      400
    );
  }

  return new Prisma.Decimal(rounded.toFixed(2));
}

function formatTransaction(txRow: {
  id: string;
  type: TransactionType;
  amount: Prisma.Decimal;
  balanceBefore: Prisma.Decimal;
  balanceAfter: Prisma.Decimal;
  referenceId: string | null;
  description: string | null;
  createdAt: Date;
}) {
  return {
    id: txRow.id,
    type: txRow.type,
    amount: Number(txRow.amount),
    balanceBefore: Number(txRow.balanceBefore),
    balanceAfter: Number(txRow.balanceAfter),
    referenceId: txRow.referenceId,
    description: txRow.description,
    createdAt: txRow.createdAt.toISOString(),
  };
}

/**
 * Atomically mutates the user's virtual account balance inside an active Prisma
 * transaction using a PostgreSQL row-level lock (FOR UPDATE) to prevent race conditions
 * and double-spends across wallet transfers and trading execution.
 */
export async function applyAccountMutation(
  tx: Prisma.TransactionClient,
  input: AccountMutationInput
) {
  const isTransfer =
    input.type === TransactionType.DEPOSIT ||
    input.type === TransactionType.WITHDRAWAL;
  const amountDecimal = parsePositiveCurrencyAmount(
    input.amount,
    isTransfer ? MAX_VIRTUAL_TRANSFER_PKR : 1_000_000_000
  );

  const accountRow =
    input.lockedAccount ??
    (
      await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, balance, currency
        FROM accounts
        WHERE user_id = ${input.userId}
        FOR UPDATE
      `
    )[0];
  if (!accountRow) {
    throw new AppError("Virtual wallet account not found.", 404);
  }

  const balanceBefore = new Prisma.Decimal(accountRow.balance);
  const isDebit =
    input.type === TransactionType.WITHDRAWAL ||
    input.type === TransactionType.BUY_DEBIT;

  if (isDebit) {
    if (input.type === TransactionType.WITHDRAWAL) {
      const reservedCash = await computeReservedBuyCash(tx, input.userId);
      const withdrawable = Prisma.Decimal.max(
        new Prisma.Decimal(0),
        balanceBefore.minus(reservedCash)
      );

      if (withdrawable.lessThan(amountDecimal)) {
        const formatNum = (val: Prisma.Decimal) =>
          Number(val).toLocaleString("en-PK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
        throw new AppError(
          reservedCash.greaterThan(0)
            ? `Insufficient withdrawable virtual balance. Available: Rs. ${formatNum(
                withdrawable
              )} (Rs. ${formatNum(reservedCash)} reserved in open BUY orders).`
            : `Insufficient virtual balance. Available: Rs. ${formatNum(
                balanceBefore
              )}.`,
          400
        );
      }
    } else if (balanceBefore.lessThan(amountDecimal)) {
      throw new AppError(
        `Insufficient virtual balance. Available: Rs. ${Number(balanceBefore).toLocaleString("en-PK", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}.`,
        400
      );
    }
  }

  const balanceAfter = isDebit
    ? balanceBefore.minus(amountDecimal)
    : balanceBefore.plus(amountDecimal);

  const updatedAccount = await tx.account.update({
    where: { id: accountRow.id },
    data: { balance: balanceAfter },
  });

  const ledgerEntry = await tx.transaction.create({
    data: {
      accountId: accountRow.id,
      userId: input.userId,
      type: input.type,
      amount: amountDecimal,
      balanceBefore,
      balanceAfter,
      referenceId: input.referenceId ?? null,
      description: input.description?.trim() || null,
    },
  });

  return {
    account: {
      id: updatedAccount.id,
      balance: Number(updatedAccount.balance),
      currency: updatedAccount.currency,
      updatedAt: updatedAccount.updatedAt.toISOString(),
    },
    transaction: formatTransaction(ledgerEntry),
  };
}

/**
 * Returns the authenticated user's virtual wallet summary and aggregate totals.
 */
export async function getWalletSummary(userId: string) {
  const account = await prisma.account.findUnique({
    where: { userId },
  });

  if (!account) {
    throw new AppError("Virtual wallet account not found.", 404);
  }

  const [grouped, reservedCash] = await Promise.all([
    prisma.transaction.groupBy({
      by: ["type"],
      where: { accountId: account.id },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    computeReservedBuyCash(prisma, userId),
  ]);

  let totalInitialCredit = 0;
  let totalDeposited = 0;
  let totalWithdrawn = 0;
  let totalBuyDebits = 0;
  let totalSellCredits = 0;
  let transactionCount = 0;

  for (const row of grouped) {
    const sum = Number(row._sum.amount ?? 0);
    transactionCount += row._count._all;

    switch (row.type) {
      case TransactionType.INITIAL_CREDIT:
        totalInitialCredit = sum;
        break;
      case TransactionType.DEPOSIT:
        totalDeposited = sum;
        break;
      case TransactionType.WITHDRAWAL:
        totalWithdrawn = sum;
        break;
      case TransactionType.BUY_DEBIT:
        totalBuyDebits = sum;
        break;
      case TransactionType.SELL_CREDIT:
        totalSellCredits = sum;
        break;
    }
  }

  const balanceDecimal = new Prisma.Decimal(account.balance);
  const withdrawableBalance = Prisma.Decimal.max(
    new Prisma.Decimal(0),
    balanceDecimal.minus(reservedCash)
  );

  return {
    account: {
      id: account.id,
      balance: Number(account.balance),
      currency: account.currency,
      updatedAt: account.updatedAt.toISOString(),
    },
    summary: {
      totalInitialCredit,
      totalDeposited,
      totalWithdrawn,
      totalBuyDebits,
      totalSellCredits,
      transactionCount,
      reservedCash: Number(reservedCash.toFixed(2)),
      withdrawableBalance: Number(withdrawableBalance.toFixed(2)),
    },
    isVirtual: true,
  };
}

/**
 * Credits virtual funds to the user's wallet inside an atomic transaction.
 */
export async function depositVirtualFunds(
  userId: string,
  amount: number,
  description?: string
) {
  return prisma.$transaction(
    (tx) =>
      applyAccountMutation(tx, {
        userId,
        type: TransactionType.DEPOSIT,
        amount,
        description: description?.trim() || "Virtual wallet deposit",
      }),
    INTERACTIVE_TRANSACTION_OPTIONS
  );
}

/**
 * Debits virtual funds from the user's wallet inside an atomic transaction.
 */
export async function withdrawVirtualFunds(
  userId: string,
  amount: number,
  description?: string
) {
  return prisma.$transaction(
    (tx) =>
      applyAccountMutation(tx, {
        userId,
        type: TransactionType.WITHDRAWAL,
        amount,
        description: description?.trim() || "Virtual wallet withdrawal",
      }),
    INTERACTIVE_TRANSACTION_OPTIONS
  );
}

/**
 * Lists paginated wallet ledger transactions for the authenticated user.
 */
export async function getWalletTransactions(
  userId: string,
  options: { page: number; limit: number; type?: TransactionType }
) {
  const { page, limit, type } = options;
  const where: Prisma.TransactionWhereInput = {
    userId,
    ...(type ? { type } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    transactions: rows.map(formatTransaction),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
