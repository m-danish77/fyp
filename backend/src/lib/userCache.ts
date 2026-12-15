import { UserRole } from "@prisma/client";

/**
 * Minimal authenticated-user shape used by request handlers.
 * Kept structurally identical to the Prisma fields selected in `requireAuth`.
 */
export interface CachedAuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
}

/**
 * Short-lived cache for the per-request user lookup.
 *
 * Every authenticated request otherwise pays a full database round trip before
 * its handler runs. A 30s TTL removes that cost from bursts (order placement,
 * availability + profile refreshes) while still picking up role/status changes
 * quickly. Mutations that can change these fields call `invalidateCachedUser`.
 */
const USER_CACHE_TTL_MS = 30_000;
// Bound memory usage under high-traffic/multi-tenant workloads; entries are
// evicted oldest-first once the cache reaches this size.
const MAX_USER_CACHE_ENTRIES = 5_000;

const userCache = new Map<
  string,
  { user: CachedAuthUser; expiresAt: number }
>();

function pruneExpired(now: number): void {
  for (const [userId, entry] of userCache) {
    if (entry.expiresAt <= now) {
      userCache.delete(userId);
    }
  }
}

export function getCachedUser(userId: string): CachedAuthUser | null {
  const entry = userCache.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    userCache.delete(userId);
    return null;
  }
  return entry.user;
}

export function setCachedUser(user: CachedAuthUser): void {
  const now = Date.now();
  // Refresh insertion order so active users are retained longest.
  userCache.delete(user.id);
  if (userCache.size >= MAX_USER_CACHE_ENTRIES) {
    pruneExpired(now);
    while (userCache.size >= MAX_USER_CACHE_ENTRIES) {
      const oldestKey = userCache.keys().next().value;
      if (oldestKey === undefined) break;
      userCache.delete(oldestKey);
    }
  }
  userCache.set(user.id, {
    user,
    expiresAt: now + USER_CACHE_TTL_MS,
  });
}

export function invalidateCachedUser(userId: string): void {
  userCache.delete(userId);
}
