import { EventEmitter } from "node:events";
import { getRedisPubSubClients, isRedisConnected } from "../lib/redis";
import type { MarketIndexQuote, MarketQuote } from "./marketData";

export interface MarketTicksEvent {
  type: "market:ticks";
  marketStatus: "SIMULATED_OPEN" | "SIMULATED_CLOSED";
  indices: MarketIndexQuote[];
  quotes: MarketQuote[];
  timestamp: string;
}

export interface UserOrderEvent {
  type: "order:updated";
  userId: string;
  order: unknown;
  trade?: unknown | null;
  buyingPower?: unknown;
  timestamp: string;
}

export interface UserPortfolioEvent {
  type: "portfolio:updated";
  userId: string;
  summary: unknown;
  holdings: unknown[];
  timestamp: string;
}

const CHANNEL_MARKET_TICKS = "market:ticks";
const CHANNEL_ORDER_PREFIX = "order:user:";
const CHANNEL_PORTFOLIO_PREFIX = "portfolio:user:";

export const REDIS_CHANNEL_MARKET_TICKS = "psx:market:ticks";
export const REDIS_CHANNEL_USER_ORDERS = "psx:user:orders";
export const REDIS_CHANNEL_USER_PORTFOLIO = "psx:user:portfolio";

class RealtimeEventBus {
  private emitter = new EventEmitter();
  private redisPubSubActive = false;
  private boundMessageHandler:
    | ((channel: string, message: string) => void)
    | null = null;

  constructor() {
    this.emitter.setMaxListeners(200);
  }

  /**
   * Subscribes the Redis subscriber client to PSX Pub/Sub channels so events
   * fan out through Redis before reaching connected WebSocket clients.
   */
  async enableRedisPubSub(): Promise<boolean> {
    if (this.redisPubSubActive) return true;
    const { pub, sub } = getRedisPubSubClients();
    if (!isRedisConnected() || !pub || !sub) {
      return false;
    }

    this.boundMessageHandler = (channel: string, message: string) => {
      try {
        if (channel === REDIS_CHANNEL_MARKET_TICKS) {
          const event = JSON.parse(message) as MarketTicksEvent;
          this.emitter.emit(CHANNEL_MARKET_TICKS, event);
        } else if (channel === REDIS_CHANNEL_USER_ORDERS) {
          const event = JSON.parse(message) as UserOrderEvent;
          this.emitter.emit(`${CHANNEL_ORDER_PREFIX}${event.userId}`, event);
        } else if (channel === REDIS_CHANNEL_USER_PORTFOLIO) {
          const event = JSON.parse(message) as UserPortfolioEvent;
          this.emitter.emit(
            `${CHANNEL_PORTFOLIO_PREFIX}${event.userId}`,
            event
          );
        }
      } catch (err) {
        console.warn("[Redis PubSub Parse Error]", err);
      }
    };

    sub.on("message", this.boundMessageHandler);
    try {
      await sub.subscribe(
        REDIS_CHANNEL_MARKET_TICKS,
        REDIS_CHANNEL_USER_ORDERS,
        REDIS_CHANNEL_USER_PORTFOLIO
      );
    } catch (err) {
      sub.off("message", this.boundMessageHandler);
      this.boundMessageHandler = null;
      console.warn(
        "[PSX Redis Pub/Sub] Subscribe failed, using in-process events:",
        err instanceof Error ? err.message : err
      );
      return false;
    }

    this.redisPubSubActive = true;
    console.log("[PSX Redis Pub/Sub] Subscribed to real-time channels");
    return true;
  }

  async disableRedisPubSub(): Promise<void> {
    if (!this.redisPubSubActive) return;
    this.redisPubSubActive = false;

    const { sub } = getRedisPubSubClients();
    if (sub && this.boundMessageHandler) {
      sub.off("message", this.boundMessageHandler);
      try {
        await sub.unsubscribe(
          REDIS_CHANNEL_MARKET_TICKS,
          REDIS_CHANNEL_USER_ORDERS,
          REDIS_CHANNEL_USER_PORTFOLIO
        );
      } catch {
        // Ignore during shutdown
      }
    }
    this.boundMessageHandler = null;
  }

  isRedisPubSubEnabled(): boolean {
    return this.redisPubSubActive;
  }

  private publishOrEmit(
    redisChannel: string,
    localChannel: string,
    event: unknown
  ) {
    // Only use Redis when the subscriber connection is also ready. Otherwise a
    // successful publish could be consumed by nobody and the event would be lost.
    if (this.redisPubSubActive && isRedisConnected()) {
      const { pub } = getRedisPubSubClients();
      if (pub) {
        void pub.publish(redisChannel, JSON.stringify(event)).catch(() => {
          this.emitter.emit(localChannel, event);
        });
        return;
      }
    }
    this.emitter.emit(localChannel, event);
  }

  emitMarketTicks(event: MarketTicksEvent) {
    this.publishOrEmit(REDIS_CHANNEL_MARKET_TICKS, CHANNEL_MARKET_TICKS, event);
  }

  onMarketTicks(listener: (event: MarketTicksEvent) => void): () => void {
    this.emitter.on(CHANNEL_MARKET_TICKS, listener);
    return () => {
      this.emitter.off(CHANNEL_MARKET_TICKS, listener);
    };
  }

  emitUserOrderUpdate(event: UserOrderEvent) {
    this.publishOrEmit(
      REDIS_CHANNEL_USER_ORDERS,
      `${CHANNEL_ORDER_PREFIX}${event.userId}`,
      event
    );
  }

  onUserOrderUpdate(
    userId: string,
    listener: (event: UserOrderEvent) => void
  ): () => void {
    const channel = `${CHANNEL_ORDER_PREFIX}${userId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  emitUserPortfolioUpdate(event: UserPortfolioEvent) {
    this.publishOrEmit(
      REDIS_CHANNEL_USER_PORTFOLIO,
      `${CHANNEL_PORTFOLIO_PREFIX}${event.userId}`,
      event
    );
  }

  onUserPortfolioUpdate(
    userId: string,
    listener: (event: UserPortfolioEvent) => void
  ): () => void {
    const channel = `${CHANNEL_PORTFOLIO_PREFIX}${userId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }
}

export const realtimeBus = new RealtimeEventBus();
