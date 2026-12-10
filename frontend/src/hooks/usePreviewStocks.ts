"use client";

import { useEffect, useState } from "react";
import { FALLBACK_STOCKS } from "@/data/mockDashboard";
import { API_BASE_URL } from "@/lib/api";
import { MarketPreviewResponse, StockPreview } from "@/types/market";

export function usePreviewStocks() {
  const [stocks, setStocks] = useState<StockPreview[]>(FALLBACK_STOCKS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/market/preview`);
        if (!active || !res.ok) return;
        const data = (await res.json()) as MarketPreviewResponse;
        if (Array.isArray(data.stocks) && data.stocks.length > 0) {
          setStocks(data.stocks);
        }
      } catch {
        // Keep fallback sample stocks when backend is offline.
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  return { stocks, loading };
}
