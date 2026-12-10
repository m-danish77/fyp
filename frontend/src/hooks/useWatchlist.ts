"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import { WatchlistItem, WatchlistResponse } from "@/types/market";

export function useWatchlist() {
  const { token, user } = useAuth();
  const { quotesBySymbol } = useRealtime();
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [busySymbol, setBusySymbol] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;

    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<WatchlistResponse>("/api/watchlist", {
        token,
      });
      setItems(data.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load watchlist."
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!user || !token) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      await refresh();
    });

    return () => {
      active = false;
    };
  }, [user, token, refresh]);

  const effectiveItems = useMemo(
    () =>
      user && token
        ? items.map((item) => ({
            ...item,
            stock: quotesBySymbol[item.stock.symbol] ?? item.stock,
          }))
        : [],
    [items, quotesBySymbol, token, user]
  );

  const symbolSet = useMemo(
    () => new Set(effectiveItems.map((item) => item.stock.symbol)),
    [effectiveItems]
  );

  const addStock = useCallback(
    async (symbol: string) => {
      if (!token) return;
      const normalized = symbol.trim().toUpperCase();
      setBusySymbol(normalized);
      setError(null);
      try {
        const res = await apiFetch<{ item: WatchlistItem }>("/api/watchlist", {
          method: "POST",
          token,
          body: JSON.stringify({ symbol: normalized }),
        });
        setItems((prev) => {
          const exists = prev.some(
            (i) => i.stock.symbol === res.item.stock.symbol
          );
          return exists
            ? prev.map((i) =>
                i.stock.symbol === res.item.stock.symbol ? res.item : i
              )
            : [res.item, ...prev];
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to add stock to watchlist."
        );
      } finally {
        setBusySymbol(null);
      }
    },
    [token]
  );

  const removeStock = useCallback(
    async (symbol: string) => {
      if (!token) return;
      const normalized = symbol.trim().toUpperCase();
      setBusySymbol(normalized);
      setError(null);
      try {
        await apiFetch<{ symbol: string; removed: boolean }>(
          `/api/watchlist/${encodeURIComponent(normalized)}`,
          {
            method: "DELETE",
            token,
          }
        );
        setItems((prev) =>
          prev.filter((item) => item.stock.symbol !== normalized)
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to remove stock from watchlist."
        );
      } finally {
        setBusySymbol(null);
      }
    },
    [token]
  );

  const toggleStock = useCallback(
    async (symbol: string) => {
      const normalized = symbol.trim().toUpperCase();
      if (symbolSet.has(normalized)) {
        await removeStock(normalized);
      } else {
        await addStock(normalized);
      }
    },
    [addStock, removeStock, symbolSet]
  );

  return {
    items: effectiveItems,
    symbolSet,
    loading: user && token ? loading : false,
    busySymbol,
    error: user && token ? error : null,
    refresh,
    addStock,
    removeStock,
    toggleStock,
  };
}
