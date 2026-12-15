"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { FALLBACK_INDICES } from "@/data/mockDashboard";
import { API_BASE_URL, AUTH_UNAUTHORIZED_EVENT } from "@/lib/api";
import { IndexPreview, MarketQuote } from "@/types/market";
import {
  ServerWsMessage,
  WsConnectionState,
  WsOrderEventPayload,
  WsPortfolioEventPayload,
} from "@/types/realtime";

function resolveWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  return `${API_BASE_URL.replace(/^http/i, "ws")}/ws`;
}

interface RealtimeContextValue {
  connectionState: WsConnectionState;
  marketStatus: "SIMULATED_OPEN" | "SIMULATED_CLOSED";
  indices: IndexPreview[];
  quotesBySymbol: Record<string, MarketQuote>;
  lastTickAt: string | null;
  lastOrderEvent: WsOrderEventPayload | null;
  lastPortfolioEvent: WsPortfolioEventPayload | null;
}

interface StoredOrderEvent {
  token: string;
  payload: WsOrderEventPayload;
}

interface StoredPortfolioEvent {
  token: string;
  payload: WsPortfolioEventPayload;
}

const RealtimeContext = createContext<RealtimeContextValue | undefined>(
  undefined
);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token, user, refreshProfile } = useAuth();
  const [connectionState, setConnectionState] =
    useState<WsConnectionState>("connecting");
  const [marketStatus, setMarketStatus] = useState<
    "SIMULATED_OPEN" | "SIMULATED_CLOSED"
  >("SIMULATED_OPEN");
  const [indices, setIndices] = useState<IndexPreview[]>(FALLBACK_INDICES);
  const [quotesBySymbol, setQuotesBySymbol] = useState<
    Record<string, MarketQuote>
  >({});
  const [lastTickAt, setLastTickAt] = useState<string | null>(null);
  // User-scoped events are stored with the token that received them so a
  // token change (logout or account switch) hides them synchronously.
  const [storedOrderEvent, setStoredOrderEvent] =
    useState<StoredOrderEvent | null>(null);
  const [storedPortfolioEvent, setStoredPortfolioEvent] =
    useState<StoredPortfolioEvent | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(token);
  const userIdRef = useRef<string | null>(user?.id ?? null);
  const refreshProfileRef = useRef(refreshProfile);

  useEffect(() => {
    tokenRef.current = token;
    userIdRef.current = user?.id ?? null;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "auth", token: token ?? null }));
    }
  }, [token, user?.id]);

  useEffect(() => {
    refreshProfileRef.current = refreshProfile;
  }, [refreshProfile]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function scheduleReconnect() {
      if (!active) return;
      attempt += 1;
      const delayMs = Math.min(15_000, 1500 * Math.pow(1.6, attempt - 1));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delayMs);
    }

    function connect() {
      if (!active) return;

      const wsUrl = resolveWsUrl();
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setConnectionState("disconnected");
        scheduleReconnect();
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) {
          ws.close();
          return;
        }
        attempt = 0;
        setConnectionState("connected");
        if (tokenRef.current) {
          ws.send(JSON.stringify({ type: "auth", token: tokenRef.current }));
        }
      };

      ws.onmessage = (event) => {
        if (!active) return;
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerWsMessage;
        } catch {
          return;
        }

        if (msg.type === "market:snapshot" || msg.type === "market:ticks") {
          setMarketStatus(msg.marketStatus);
          if (Array.isArray(msg.indices) && msg.indices.length > 0) {
            setIndices(msg.indices);
          }
          if (Array.isArray(msg.quotes)) {
            setQuotesBySymbol((prev) => {
              const next = { ...prev };
              for (const q of msg.quotes) {
                next[q.symbol] = q;
              }
              return next;
            });
          }
          setLastTickAt(msg.timestamp);
          return;
        }

        if (msg.type === "auth:error") {
          const activeToken = tokenRef.current;
          if (activeToken) {
            window.dispatchEvent(
              new CustomEvent(AUTH_UNAUTHORIZED_EVENT, {
                detail: { token: activeToken },
              })
            );
          }
          return;
        }

        if (msg.type === "order:updated") {
          const activeToken = tokenRef.current;
          const activeUserId = userIdRef.current;
          if (
            !activeToken ||
            !activeUserId ||
            msg.userId !== activeUserId
          ) {
            return;
          }
          setStoredOrderEvent({
            token: activeToken,
            payload: {
              userId: msg.userId,
              order: msg.order,
              trade: msg.trade ?? null,
              buyingPower: msg.buyingPower,
              timestamp: msg.timestamp,
              receivedAtMs: Date.now(),
            },
          });
          if (msg.trade) {
            void refreshProfileRef.current().catch(() => undefined);
          }
          return;
        }

        if (msg.type === "portfolio:updated") {
          const activeToken = tokenRef.current;
          const activeUserId = userIdRef.current;
          if (
            !activeToken ||
            !activeUserId ||
            msg.userId !== activeUserId
          ) {
            return;
          }
          setStoredPortfolioEvent({
            token: activeToken,
            payload: {
              userId: msg.userId,
              summary: msg.summary,
              holdings: msg.holdings,
              timestamp: msg.timestamp,
              receivedAtMs: Date.now(),
            },
          });
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!active) return;
        setConnectionState("disconnected");
        scheduleReconnect();
      };

      ws.onerror = () => {
        // Error triggers onclose which schedules clean backoff reconnect.
      };
    }

    connect();

    return () => {
      active = false;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        ws.close();
      }
    };
  }, []);

  const lastOrderEvent =
    token && storedOrderEvent?.token === token
      ? storedOrderEvent.payload
      : null;
  const lastPortfolioEvent =
    token && storedPortfolioEvent?.token === token
      ? storedPortfolioEvent.payload
      : null;

  const value = useMemo<RealtimeContextValue>(
    () => ({
      connectionState,
      marketStatus,
      indices,
      quotesBySymbol,
      lastTickAt,
      lastOrderEvent,
      lastPortfolioEvent,
    }),
    [
      connectionState,
      marketStatus,
      indices,
      quotesBySymbol,
      lastTickAt,
      lastOrderEvent,
      lastPortfolioEvent,
    ]
  );

  return (
    <RealtimeContext.Provider value={value}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error("useRealtime must be used inside a RealtimeProvider.");
  }
  return ctx;
}
