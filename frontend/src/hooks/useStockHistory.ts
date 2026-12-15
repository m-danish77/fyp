"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSimulatedCandles,
  isCurrentCandleBucket,
} from "@/lib/chart";
import { ApiError, apiFetch } from "@/lib/api";
import {
  ChartTimeframe,
  PriceCandle,
  StockHistoryResponse,
  StockPreview,
} from "@/types/market";

export function useStockHistory(
  stock: StockPreview | undefined,
  range: ChartTimeframe
) {
  const [candles, setCandles] = useState<PriceCandle[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [isDatabaseHistory, setIsDatabaseHistory] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [usingFallback, setUsingFallback] = useState<boolean>(false);

  const symbol = stock?.symbol ?? "";
  const stockRef = useRef<StockPreview | undefined>(stock);

  useEffect(() => {
    stockRef.current = stock;
  }, [stock]);

  useEffect(() => {
    let active = true;

    async function loadHistory() {
      setLoading(Boolean(symbol));
      setCandles([]);
      setIsDatabaseHistory(false);
      setError(null);
      setUsingFallback(false);

      if (!symbol) {
        setLoading(false);
        return;
      }

      try {
        const data = await apiFetch<StockHistoryResponse>(
          `/api/stocks/${encodeURIComponent(symbol)}/history?range=${range}`
        );
        if (!active) return;
        setCandles(data.candles);
        setIsDatabaseHistory(data.source !== "SIMULATED_MODEL");
      } catch (err) {
        if (!active) return;
        const currentStock = stockRef.current;
        if (!currentStock) {
          setCandles([]);
          setError(
            err instanceof Error ? err.message : "Failed to load price history."
          );
          return;
        }
        // A server-side HTTP error (401/404/500) is not the same as an
        // unreachable backend; surface it instead of fabricating candles.
        if (err instanceof ApiError) {
          setCandles([]);
          setError(err.message || "Failed to load price history.");
          return;
        }
        // Network failure: deterministic offline model keeps the chart usable.
        setCandles(buildSimulatedCandles(currentStock, range));
        setIsDatabaseHistory(false);
        setUsingFallback(true);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadHistory();
    return () => {
      active = false;
    };
  }, [range, symbol]);

  const livePrice = stock?.price;
  const liveCandles = useMemo(() => {
    if (!symbol || candles.length === 0 || livePrice === undefined) {
      return candles;
    }
    const last = candles[candles.length - 1];
    // Never rewrite a candle from a closed bucket; only the bucket currently
    // in progress may be overlaid with the latest simulated quote.
    if (!isCurrentCandleBucket(last.recordedAt, range)) {
      return candles;
    }
    const next = [...candles];
    next[next.length - 1] = {
      ...last,
      close: livePrice,
      high: Math.max(last.high, livePrice),
      low: Math.min(last.low, livePrice),
    };
    return next;
  }, [candles, livePrice, range, symbol]);

  if (!symbol) {
    return {
      candles: [] as PriceCandle[],
      loading: false,
      isDatabaseHistory: false,
      error: null as string | null,
      usingFallback: false,
    };
  }

  return {
    candles: liveCandles,
    loading,
    isDatabaseHistory,
    error,
    usingFallback,
  };
}
