"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildSimulatedSeries } from "@/data/mockDashboard";
import { apiFetch } from "@/lib/api";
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

  const symbol = stock?.symbol ?? "";
  const stockRef = useRef<StockPreview | undefined>(stock);

  useEffect(() => {
    stockRef.current = stock;
  }, [stock]);

  useEffect(() => {
    if (!symbol) {
      return;
    }

    let active = true;

    async function loadHistory() {
      setLoading(true);
      try {
        const data = await apiFetch<StockHistoryResponse>(
          `/api/stocks/${encodeURIComponent(symbol)}/history?range=${range}`
        );
        if (!active) return;
        setCandles(data.candles);
        setIsDatabaseHistory(true);
      } catch {
        if (!active) return;
        const currentStock = stockRef.current;
        if (!currentStock) return;
        const fallbackPoints = buildSimulatedSeries(currentStock, range);
        const now = Date.now();
        const stepMs =
          range === "1D" ? 20 * 60 * 1000 : 24 * 60 * 60 * 1000;
        const synthetic: PriceCandle[] = fallbackPoints.map((close, idx) => ({
          open: idx === 0 ? currentStock.open : fallbackPoints[idx - 1],
          high: close,
          low: close,
          close,
          volume: Math.round(currentStock.volume / fallbackPoints.length),
          timeframe: range === "1D" ? "M15" : "D1",
          recordedAt: new Date(
            now - (fallbackPoints.length - 1 - idx) * stepMs
          ).toISOString(),
        }));
        setCandles(synthetic);
        setIsDatabaseHistory(false);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadHistory();
    return () => {
      active = false;
    };
  }, [symbol, range]);

  const livePrice = stock?.price;
  const liveCandles = useMemo(() => {
    if (!symbol || candles.length === 0 || livePrice === undefined) {
      return candles;
    }
    const next = [...candles];
    const last = next[next.length - 1];
    next[next.length - 1] = {
      ...last,
      close: livePrice,
      high: Math.max(last.high, livePrice),
      low: Math.min(last.low, livePrice),
    };
    return next;
  }, [candles, livePrice, symbol]);

  if (!symbol) {
    return {
      candles: [] as PriceCandle[],
      loading: false,
      isDatabaseHistory: false,
    };
  }

  return { candles: liveCandles, loading, isDatabaseHistory };
}
