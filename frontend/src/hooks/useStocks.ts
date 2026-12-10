"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRealtime } from "@/context/RealtimeContext";
import { FALLBACK_STOCKS } from "@/data/mockDashboard";
import { apiFetch } from "@/lib/api";
import {
  MarketQuote,
  StockPreview,
  StocksListResponse,
} from "@/types/market";

function toFallbackQuotes(): MarketQuote[] {
  return FALLBACK_STOCKS.map((s) => {
    const change = Number((s.price - s.previousClose).toFixed(2));
    const changePercent =
      s.previousClose > 0
        ? Number(((change / s.previousClose) * 100).toFixed(2))
        : 0;
    return {
      ...s,
      id: s.symbol,
      change,
      changePercent,
      isActive: true,
      updatedAt: new Date(0).toISOString(),
    };
  });
}

const FALLBACK_QUOTES = toFallbackQuotes();
const FALLBACK_SECTORS = Array.from(
  new Set(FALLBACK_QUOTES.map((s) => s.sector))
).sort();

export function toMarketQuote(stock: StockPreview): MarketQuote {
  if ("change" in stock && "id" in stock) {
    return stock as MarketQuote;
  }
  const change = Number((stock.price - stock.previousClose).toFixed(2));
  const changePercent =
    stock.previousClose > 0
      ? Number(((change / stock.previousClose) * 100).toFixed(2))
      : 0;
  return {
    ...stock,
    id: stock.symbol,
    change,
    changePercent,
    isActive: true,
    updatedAt: new Date(0).toISOString(),
  };
}

export function useStocks(options?: { search?: string; sector?: string }) {
  const search = options?.search?.trim() ?? "";
  const sector = options?.sector?.trim() ?? "";
  const { quotesBySymbol } = useRealtime();
  const [stocks, setStocks] = useState<MarketQuote[]>(FALLBACK_QUOTES);
  const [sectors, setSectors] = useState<string[]>(FALLBACK_SECTORS);
  const [loading, setLoading] = useState(true);
  const [isBackendData, setIsBackendData] = useState(false);

  const fetchStocks = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (sector && sector !== "ALL") params.set("sector", sector);
    const qs = params.toString();

    const data = await apiFetch<StocksListResponse>(
      `/api/stocks${qs ? `?${qs}` : ""}`
    );
    return data;
  }, [search, sector]);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const data = await fetchStocks();
        if (!active) return;
        setStocks(data.stocks);
        if (Array.isArray(data.sectors) && data.sectors.length > 0) {
          setSectors(data.sectors);
        }
        setIsBackendData(true);
      } catch {
        if (!active) return;
        const q = search.toLowerCase();
        const filtered = FALLBACK_QUOTES.filter((s) => {
          const matchesSector =
            !sector || sector === "ALL" || s.sector === sector;
          const matchesSearch =
            !q ||
            s.symbol.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q) ||
            s.sector.toLowerCase().includes(q);
          return matchesSector && matchesSearch;
        });
        setStocks(filtered);
        setSectors(FALLBACK_SECTORS);
        setIsBackendData(false);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [fetchStocks, search, sector]);

  const liveStocks = useMemo(
    () => stocks.map((s) => quotesBySymbol[s.symbol] ?? s),
    [quotesBySymbol, stocks]
  );

  return { stocks: liveStocks, sectors, loading, isBackendData };
}
