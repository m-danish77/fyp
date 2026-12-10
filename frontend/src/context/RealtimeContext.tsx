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
import { API_BASE_URL } from "@/lib/api";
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

const RealtimeContext = createContext<RealtimeContextValue | undefined>(
  undefined
);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token, refreshProfile } = useAuth();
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
  const [lastOrderEvent, setLastOrderEvent] =
    useState<WsOrderEventPayload | null>(null);
  const [lastPortfolioEvent, setLastPortfolioEvent] =
    useState<WsPortfolioEventPayload | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(token);
  const refreshProfileRef = useRef(refreshProfile);

  useEffect(() => {
    tokenRef.current = token;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "auth", token: token ?? null }));
    }
    if (!token) {
      Promise.resolve().then(() => {
        setLastOrderEvent(null);
        setLastPortfolioEvent(null);
      });
    }
  }, [token]);

  useEffect(() => {
    refreshProfileRef.current = refreshProfile;
  }, [refreshProfile]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function connect() {
      if (!active) return;

      const wsUrl = resolveWsUrl();
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setConnectionState("disconnected");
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

        if (msg.type === "order:updated") {
          setLastOrderEvent({
            order: msg.order,
            trade: msg.trade ?? null,
            buyingPower: msg.buyingPower,
            timestamp: msg.timestamp,
          });
          if (msg.trade) {
            void refreshProfileRef.current().catch(() => undefined);
          }
          return;
        }

        if (msg.type === "portfolio:updated") {
          setLastPortfolioEvent({
            summary: msg.summary,
            holdings: msg.holdings,
            timestamp: msg.timestamp,
          });
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!active) return;
        setConnectionState("disconnected");
        attempt += 1;
        const delayMs = Math.min(15_000, 1500 * Math.pow(1.6, attempt - 1));
        reconnectTimer = setTimeout(connect, delayMs);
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
