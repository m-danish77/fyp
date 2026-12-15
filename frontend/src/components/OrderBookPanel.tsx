"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import { StockOrderBookResponse } from "@/types/order";

interface OrderBookPanelProps {
  symbol: string;
  currentPrice: number;
  refreshTrigger?: number;
}

// Market ticks arrive every couple of seconds; coalesce book refreshes so we
// never fire overlapping requests or refetch on every realtime event burst.
const MIN_REFRESH_INTERVAL_MS = 1000;

export function OrderBookPanel({
  symbol,
  currentPrice,
  refreshTrigger = 0,
}: OrderBookPanelProps) {
  const { lastTickAt, lastOrderEvent } = useRealtime();
  const [book, setBook] = useState<StockOrderBookResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const lastFetchAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const lastTriggerRef = useRef({ symbol, refreshTrigger });

  const fetchNow = useCallback(async (targetSymbol: string) => {
    if (!targetSymbol) return;
    const requestId = ++requestIdRef.current;
    lastFetchAtRef.current = Date.now();
    try {
      const data = await apiFetch<StockOrderBookResponse>(
        `/api/stocks/${encodeURIComponent(targetSymbol)}/order-book`
      );
      if (requestId !== requestIdRef.current) return;
      if (
        typeof data.symbol === "string" &&
        data.symbol.toUpperCase() !== targetSymbol.toUpperCase()
      ) {
        return;
      }
      setBook(data);
      setError(null);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      // Keep the prior snapshot on transient errors, but make the failure visible.
      setError(
        err instanceof Error ? err.message : "Failed to refresh order book."
      );
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const previous = lastTriggerRef.current;
    const symbolChanged = previous.symbol !== symbol;
    const explicitRefresh =
      symbolChanged || previous.refreshTrigger !== refreshTrigger;
    lastTriggerRef.current = { symbol, refreshTrigger };

    if (!symbol) {
      requestIdRef.current += 1;
      Promise.resolve().then(() => {
        setBook(null);
        setLoading(false);
        setError(null);
      });
      return;
    }

    if (symbolChanged) {
      // Invalidate any in-flight request for the previous symbol before reset.
      requestIdRef.current += 1;
      lastFetchAtRef.current = 0;
      Promise.resolve().then(() => {
        setBook(null);
        setLoading(true);
        setError(null);
      });
    }

    const scheduleFetch = () => {
      timerRef.current = null;
      void fetchNow(symbol);
    };

    const elapsed = Date.now() - lastFetchAtRef.current;
    if (
      explicitRefresh ||
      lastFetchAtRef.current === 0 ||
      elapsed >= MIN_REFRESH_INTERVAL_MS
    ) {
      scheduleFetch();
    } else {
      timerRef.current = window.setTimeout(
        scheduleFetch,
        MIN_REFRESH_INTERVAL_MS - elapsed
      );
    }

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [fetchNow, lastOrderEvent, lastTickAt, refreshTrigger, symbol]);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    []
  );

  const bids = book?.bids ?? [];
  const asks = book?.asks ?? [];
  const maxQty = Math.max(
    1,
    ...bids.map((b) => b.quantity),
    ...asks.map((a) => a.quantity)
  );

  return (
    <div
      className="@container rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
      aria-busy={loading}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Market Depth · {symbol}
          </h3>
          <p className="text-[11px] text-slate-500">
            Resting LIMIT orders + simulated liquidity · LTP Rs.{" "}
            <span className="font-mono font-semibold text-slate-700">
              {currentPrice.toFixed(2)}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          {book && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-slate-600">
              Spread: {book.spread.toFixed(2)}
            </span>
          )}
          <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
            {book?.openLimitOrderCount ?? 0} open limit
          </span>
        </div>
      </div>

      {/* Stack the bid/ask ladders until the panel itself is wide enough.
          Viewport breakpoints are wrong for the dashboard side rail, where a
          desktop-width screen still leaves roughly 340px for this card. */}
      {error && (
        <p role="status" className="mb-2 text-[11px] text-rose-600">
          Order book refresh failed: {error}
        </p>
      )}

      {loading && !book ? (
        <div role="status" className="py-6 text-center text-xs text-slate-400">
          Loading simulated order book...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
          {/* Bids */}
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <div className="grid grid-cols-3 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
              <span>Orders</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Bid (PKR)</span>
            </div>
            <div className="divide-y divide-slate-100">
              {bids.map((level) => {
                const widthPct = Math.min(
                  100,
                  Math.round((level.quantity / maxQty) * 100)
                );
                return (
                  <div
                    key={`bid-${level.price}`}
                    className="relative grid grid-cols-3 items-center px-2.5 py-1.5 font-mono text-xs"
                  >
                    <div
                      className="pointer-events-none absolute inset-y-0 right-0 bg-emerald-50/80"
                      style={{ width: `${widthPct}%` }}
                    />
                    <span className="relative z-10 text-slate-500">
                      {level.ordersCount}
                      {level.userOrdersCount > 0 && (
                        <span
                          className="ml-1 rounded bg-emerald-100 px-1 text-[9px] font-semibold text-emerald-800"
                          title="Includes resting user LIMIT order(s)"
                        >
                          Limit
                        </span>
                      )}
                    </span>
                    <span className="relative z-10 text-right text-slate-700">
                      {level.quantity.toLocaleString("en-PK")}
                    </span>
                    <span className="relative z-10 text-right font-semibold text-emerald-700">
                      {level.price.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Asks */}
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <div className="grid grid-cols-3 bg-rose-50/70 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-rose-800">
              <span>Ask (PKR)</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Orders</span>
            </div>
            <div className="divide-y divide-slate-100">
              {asks.map((level) => {
                const widthPct = Math.min(
                  100,
                  Math.round((level.quantity / maxQty) * 100)
                );
                return (
                  <div
                    key={`ask-${level.price}`}
                    className="relative grid grid-cols-3 items-center px-2.5 py-1.5 font-mono text-xs"
                  >
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-rose-50/80"
                      style={{ width: `${widthPct}%` }}
                    />
                    <span className="relative z-10 font-semibold text-rose-700">
                      {level.price.toFixed(2)}
                    </span>
                    <span className="relative z-10 text-right text-slate-700">
                      {level.quantity.toLocaleString("en-PK")}
                    </span>
                    <span className="relative z-10 text-right text-slate-500">
                      {level.userOrdersCount > 0 && (
                        <span
                          className="mr-1 rounded bg-rose-100 px-1 text-[10px] font-semibold text-rose-800"
                          title="Includes resting user LIMIT order(s)"
                        >
                          L
                        </span>
                      )}
                      {level.ordersCount}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
