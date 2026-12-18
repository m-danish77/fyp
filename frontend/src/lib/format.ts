/** Short, locale-aware timestamp used by order and trade lists. */
export function formatDateTimeShort(value: string): string {
  return new Date(value).toLocaleString("en-PK", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Formats a signed PKR amount with an explicit + / - prefix. */
export function formatSignedPKR(value: number): string {
  const prefix = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${prefix}Rs. ${Math.abs(value).toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Returns Tailwind text tone classes for positive, negative, or flat values. */
export function getSignedToneClass(value: number): string {
  if (value > 0) return "text-emerald-600";
  if (value < 0) return "text-rose-600";
  return "text-slate-500";
}

/**
 * Compact volume display shared by market cards, detail pages and watchlists.
 * Keeps two decimals for K/M/B buckets and falls back to a localized integer.
 */
export function formatVolume(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return Math.round(value).toLocaleString("en-PK");
}

/** Returns the visual direction for signed change/P&L values, treating zero as neutral. */
export function getChangeDirection(
  value: number
): "up" | "down" | "flat" {
  if (!Number.isFinite(value) || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}
