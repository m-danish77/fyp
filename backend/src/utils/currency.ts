import { Prisma } from "@prisma/client";
import { AppError } from "./errors";

/** Rounds a number to 2 decimal places for PKR pricing. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Converts a positive finite number to a 2-decimal Prisma.Decimal. */
export function toDecimal2(value: number): Prisma.Decimal {
  return new Prisma.Decimal(round2(value).toFixed(2));
}

/** Formats a numeric or Decimal amount with 2 decimals using en-PK grouping. */
export function formatPkrValue(value: Prisma.Decimal | number | string): string {
  return Number(value).toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export interface CurrencyValidationOptions {
  label?: string;
  maxAmount?: number;
  maxExceededMessage?: string;
}

/**
 * Validates that an input number is finite, strictly positive, has at most 2
 * decimal places, and does not exceed the configured ceiling.
 */
export function parsePositiveCurrencyAmount(
  amount: number,
  options: CurrencyValidationOptions = {}
): Prisma.Decimal {
  const {
    label = "Amount",
    maxAmount = 10_000_000,
    maxExceededMessage,
  } = options;

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(`${label} must be greater than zero.`, 400);
  }

  const rounded = round2(amount);
  if (Math.abs(amount - rounded) > 1e-6) {
    throw new AppError(`${label} can have at most 2 decimal places.`, 400);
  }

  if (rounded > maxAmount) {
    throw new AppError(
      maxExceededMessage ??
        `${label} cannot exceed Rs. ${maxAmount.toLocaleString("en-PK")}.`,
      400
    );
  }

  return new Prisma.Decimal(rounded.toFixed(2));
}
