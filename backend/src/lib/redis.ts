import Redis from "ioredis";
import { env } from "../config/env";

const disableRedis = env.disableRedis;

let commandClient: Redis | null = null;
let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let redisReady = false;

function buildRedisClient(name: string): Redis {
  const client = new Redis(env.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
    retryStrategy: (times) => {
      if (times > 5) return null;
      return Math.min(times * 500, 3000);
    },
  });

  client.on("error", (err) => {
    if (process.env.NODE_ENV !== "test") {
      console.warn(`[Redis:${name}] Connection warning:`, err.message);
    }
  });

  return client;
}

/**
 * Connects Redis command, publisher, and subscriber clients cleanly.
 * Never throws on connection failure so the API can fall back to PostgreSQL/in-process mode.
 */
export async function initRedis(): Promise<boolean> {
  if (disableRedis) {
    redisReady = false;
    console.log("[PSX Redis] Disabled via DISABLE_REDIS");
    return false;
  }

  if (redisReady && commandClient && pubClient && subClient) {
    return true;
  }

  try {
    commandClient = buildRedisClient("cmd");
    pubClient = buildRedisClient("pub");
    subClient = buildRedisClient("sub");

    await Promise.all([
      commandClient.connect(),
      pubClient.connect(),
      subClient.connect(),
    ]);

    const pong = await commandClient.ping();
    redisReady = pong === "PONG";
    if (redisReady) {
      console.log(`[PSX Redis] Connected to ${env.redisUrl}`);
    }
    return redisReady;
  } catch (err) {
    console.warn(
      "[PSX Redis] Unavailable, falling back to direct PostgreSQL/in-process bus:",
      err instanceof Error ? err.message : err
    );
    await closeRedis();
    return false;
  }
}

export function isRedisConnected(): boolean {
  return Boolean(
    redisReady &&
      commandClient &&
      commandClient.status === "ready" &&
      pubClient &&
      pubClient.status === "ready" &&
      subClient &&
      subClient.status === "ready"
  );
}

export function getRedisStatus(): "connected" | "disconnected" {
  return isRedisConnected() ? "connected" : "disconnected";
}

export function getRedisCommandClient(): Redis | null {
  return commandClient && commandClient.status === "ready"
    ? commandClient
    : null;
}

export function getRedisPubSubClients(): {
  pub: Redis | null;
  sub: Redis | null;
} {
  return {
    pub: pubClient && pubClient.status === "ready" ? pubClient : null,
    sub: subClient && subClient.status === "ready" ? subClient : null,
  };
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  const client = getRedisCommandClient();
  if (!client) return null;

  try {
    const raw = await client.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setCachedJson(
  key: string,
  value: unknown,
  ttlSeconds: number
): Promise<void> {
  const client = getRedisCommandClient();
  if (!client) return;

  try {
    await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    // Non-fatal cache write failure
  }
}

export async function deleteCacheKeys(keys: string[]): Promise<void> {
  const client = getRedisCommandClient();
  if (!client || keys.length === 0) return;

  try {
    await client.del(...keys);
  } catch {
    // Non-fatal cache invalidation failure
  }
}

export async function closeRedis(): Promise<void> {
  redisReady = false;
  const clients = [commandClient, pubClient, subClient];
  commandClient = null;
  pubClient = null;
  subClient = null;

  await Promise.all(
    clients.map(async (c) => {
      if (!c) return;
      try {
        if (c.status === "ready" || c.status === "connect") {
          await c.quit();
        } else {
          c.disconnect();
        }
      } catch {
        c.disconnect();
      }
    })
  );
}
