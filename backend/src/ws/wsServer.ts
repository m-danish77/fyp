import { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { prisma } from "../lib/prisma";
import { marketDataService } from "../services/marketData";
import { buildSimulatedIndices } from "../services/marketData/indices";
import { realtimeBus } from "../services/realtimeEvents";
import { verifyAccessToken } from "../utils/jwt";

export type WsChannel = "market:ticks" | "orders" | "portfolio";

interface ClientMeta {
  userId: string | null;
  channels: Set<WsChannel>;
  isAlive: boolean;
}

interface IncomingWsMessage {
  type?: string;
  token?: string | null;
  channels?: string[];
}

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload), (err) => {
      if (err) {
        // Send errors surface as socket errors; avoid crashing the process.
        console.warn("[WS Send Error]", err.message);
      }
    });
  } catch (err) {
    console.warn(
      "[WS Send Error]",
      err instanceof Error ? err.message : String(err)
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function resolveUserIdFromToken(token: string): Promise<string | null> {
  try {
    const payload = verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, isActive: true },
    });
    return user && user.isActive ? user.id : null;
  } catch {
    return null;
  }
}

/**
 * Attaches a WebSocket server at `/ws` onto the shared HTTP server for
 * real-time market ticks and authenticated order/portfolio notifications.
 */
export function attachWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: 64 * 1024,
  });
  const clients = new Map<WebSocket, ClientMeta>();
  const userSockets = new Map<string, Set<WebSocket>>();
  const userUnsubscribers = new Map<string, () => void>();

  wss.on("error", (err) => {
    console.warn("[WS Server Error]", err.message);
  });

  function detachUserSocket(ws: WebSocket, userId: string | null) {
    if (!userId) return;
    const set = userSockets.get(userId);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) {
      userSockets.delete(userId);
      const unsub = userUnsubscribers.get(userId);
      unsub?.();
      userUnsubscribers.delete(userId);
    }
  }

  function attachUserSocket(ws: WebSocket, userId: string) {
    let set = userSockets.get(userId);
    if (!set) {
      set = new Set();
      userSockets.set(userId, set);

      const unsubOrder = realtimeBus.onUserOrderUpdate(userId, (event) => {
        const sockets = userSockets.get(userId);
        if (!sockets) return;
        for (const clientWs of sockets) {
          const meta = clients.get(clientWs);
          if (meta?.channels.has("orders")) {
            safeSend(clientWs, event);
          }
        }
      });

      const unsubPortfolio = realtimeBus.onUserPortfolioUpdate(
        userId,
        (event) => {
          const sockets = userSockets.get(userId);
          if (!sockets) return;
          for (const clientWs of sockets) {
            const meta = clients.get(clientWs);
            if (meta?.channels.has("portfolio")) {
              safeSend(clientWs, event);
            }
          }
        }
      );

      userUnsubscribers.set(userId, () => {
        unsubOrder();
        unsubPortfolio();
      });
    }
    set.add(ws);
  }

  const unsubTicks = realtimeBus.onMarketTicks((event) => {
    for (const [ws, meta] of clients.entries()) {
      if (meta.channels.has("market:ticks")) {
        safeSend(ws, event);
      }
    }
  });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const meta: ClientMeta = {
      userId: null,
      channels: new Set<WsChannel>(["market:ticks"]),
      isAlive: true,
    };
    clients.set(ws, meta);

    ws.on("error", (err) => {
      console.warn("[WS Client Error]", err.message);
      detachUserSocket(ws, meta.userId);
      clients.delete(ws);
      try {
        ws.terminate();
      } catch {
        // Socket already closing/closed.
      }
    });

    ws.on("pong", () => {
      meta.isAlive = true;
    });

    // Authenticate initial connection if `?token=` query param is supplied.
    const urlObj = new URL(req.url ?? "/ws", "http://localhost");
    const queryToken = urlObj.searchParams.get("token");
    // Monotonic token so a slower async verification can never overwrite a
    // newer auth/logout message sent on the same socket.
    let authVersion = 0;
    let authWindowStart = Date.now();
    let authAttempts = 0;
    const MAX_AUTH_ATTEMPTS_PER_WINDOW = 30;
    const AUTH_WINDOW_MS = 10_000;

    void (async () => {
      if (queryToken) {
        const version = ++authVersion;
        const verifiedUserId = await resolveUserIdFromToken(queryToken);
        if (version === authVersion && clients.has(ws)) {
          if (verifiedUserId) {
            meta.userId = verifiedUserId;
            meta.channels.add("orders");
            meta.channels.add("portfolio");
            attachUserSocket(ws, verifiedUserId);
            safeSend(ws, { type: "auth:ok", userId: verifiedUserId });
          } else {
            safeSend(ws, {
              type: "auth:error",
              message: "Invalid or expired authentication token.",
            });
          }
        }
      }

      try {
        const overview = await marketDataService.getMarketOverview();
        safeSend(ws, {
          type: "market:snapshot",
          marketStatus: overview.marketStatus,
          indices: buildSimulatedIndices(overview.stocks),
          quotes: overview.stocks,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error("[WS Snapshot Error]", err);
      }
    })().catch((err) => {
      console.error("[WS Connection Handler Error]", err);
    });

    ws.on("message", (raw) => {
      void (async () => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw.toString());
        } catch {
          safeSend(ws, { type: "error", message: "Invalid JSON payload." });
          return;
        }
        if (!isRecord(parsed)) {
          safeSend(ws, { type: "error", message: "Invalid payload." });
          return;
        }
        const msg = parsed as IncomingWsMessage;

        if (msg.type === "ping") {
          safeSend(ws, { type: "pong", timestamp: new Date().toISOString() });
          return;
        }

        if (msg.type === "auth") {
          const nowMs = Date.now();
          if (nowMs - authWindowStart >= AUTH_WINDOW_MS) {
            authWindowStart = nowMs;
            authAttempts = 0;
          }
          authAttempts += 1;
          if (authAttempts > MAX_AUTH_ATTEMPTS_PER_WINDOW) {
            safeSend(ws, {
              type: "error",
              message: "Too many authentication attempts.",
            });
            return;
          }
          const version = ++authVersion;
          if (!msg.token) {
            detachUserSocket(ws, meta.userId);
            meta.userId = null;
            meta.channels.delete("orders");
            meta.channels.delete("portfolio");
            safeSend(ws, { type: "auth:cleared" });
            return;
          }

          const verifiedUserId = await resolveUserIdFromToken(msg.token);
          if (version !== authVersion || !clients.has(ws)) {
            return;
          }
          if (!verifiedUserId) {
            safeSend(ws, {
              type: "auth:error",
              message: "Invalid or expired authentication token.",
            });
            return;
          }

          if (meta.userId && meta.userId !== verifiedUserId) {
            detachUserSocket(ws, meta.userId);
          }
          meta.userId = verifiedUserId;
          meta.channels.add("orders");
          meta.channels.add("portfolio");
          attachUserSocket(ws, verifiedUserId);
          safeSend(ws, { type: "auth:ok", userId: verifiedUserId });
          return;
        }

        if (msg.type === "subscribe" && Array.isArray(msg.channels)) {
          for (const ch of msg.channels) {
            if (ch === "market:ticks") {
              meta.channels.add("market:ticks");
            } else if (
              (ch === "orders" || ch === "portfolio") &&
              meta.userId
            ) {
              meta.channels.add(ch);
            }
          }
          safeSend(ws, {
            type: "subscribed",
            channels: Array.from(meta.channels),
          });
          return;
        }

        if (msg.type === "unsubscribe" && Array.isArray(msg.channels)) {
          for (const ch of msg.channels) {
            if (
              ch === "market:ticks" ||
              ch === "orders" ||
              ch === "portfolio"
            ) {
              meta.channels.delete(ch);
            }
          }
          safeSend(ws, {
            type: "subscribed",
            channels: Array.from(meta.channels),
          });
        }
      })().catch((err) => {
        console.warn(
          "[WS Message Handler Error]",
          err instanceof Error ? err.message : String(err)
        );
        safeSend(ws, { type: "error", message: "Unable to process message." });
      });
    });

    ws.on("close", () => {
      detachUserSocket(ws, meta.userId);
      clients.delete(ws);
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, meta] of clients.entries()) {
      if (!meta.isAlive) {
        detachUserSocket(ws, meta.userId);
        clients.delete(ws);
        ws.terminate();
        continue;
      }
      if (ws.readyState !== WebSocket.OPEN) {
        clients.delete(ws);
        ws.terminate();
        continue;
      }
      meta.isAlive = false;
      try {
        ws.ping();
      } catch {
        detachUserSocket(ws, meta.userId);
        clients.delete(ws);
        ws.terminate();
      }
    }
  }, 30_000);
  heartbeatInterval.unref();

  return {
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(heartbeatInterval);
        unsubTicks();
        for (const unsub of userUnsubscribers.values()) {
          unsub();
        }
        userUnsubscribers.clear();
        userSockets.clear();

        const activeSockets = Array.from(clients.keys());
        clients.clear();

        for (const socket of activeSockets) {
          if (
            socket.readyState === WebSocket.OPEN ||
            socket.readyState === WebSocket.CONNECTING
          ) {
            try {
              socket.close(1001, "Server shutting down");
            } catch {
              socket.terminate();
            }
          }
        }

        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(forceTimer);
          resolve();
        };

        const forceTimer = setTimeout(() => {
          for (const socket of activeSockets) {
            if (socket.readyState !== WebSocket.CLOSED) {
              try {
                socket.terminate();
              } catch {
                // Ignore during forced shutdown
              }
            }
          }
          finish();
        }, 1000);
        forceTimer.unref();

        wss.close(() => finish());
      }),
  };
}
