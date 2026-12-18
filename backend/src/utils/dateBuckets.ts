const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/** Returns 00:00:00.000 UTC for the given date's calendar day. */
export function getDayBucketUtc(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

/** Returns the start of the enclosing 15-minute UTC candle bucket. */
export function getFifteenMinuteBucketUtc(date: Date): Date {
  return new Date(
    Math.floor(date.getTime() / FIFTEEN_MINUTES_MS) * FIFTEEN_MINUTES_MS
  );
}
