"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import { WatchlistItem, WatchlistResponse } from "@/types/market";

interface WatchlistState {
  sessionKey: string;
  items: WatchlistItem[];
}

interface WatchlistError {
  sessionKey: string;
  message: string;
}

export function useWatchlist() {
  const { token, user } = useAuth();
  const { quotesBySymbol } = useRealtime();
  const sessionKey = user && token ? `${user.id}:${token}` : null;
  const [state, setState] = useState<WatchlistState | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<WatchlistError | null>(null);
  const sessionVersionRef = useRef(0);
  const refreshIdRef = useRef(0);
  const busyRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!token || !sessionKey) return;

    const version = sessionVersionRef.current;
    const refreshId = ++refreshIdRef.current;
    const isCurrent = () =>
      version === sessionVersionRef.current &&
      refreshId === refreshIdRef.current;

    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<WatchlistResponse>("/api/watchlist", {
        token,
      });
      if (!isCurrent()) return;
      setState({ sessionKey, items: data.items });
    } catch (err) {
      if (!isCurrent()) return;
      setError({
        sessionKey,
        message:
          err instanceof Error ? err.message : "Failed to load watchlist.",
      });
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [sessionKey, token]);

  useEffect(() => {
    if (!sessionKey) return;
    let active = true;
    const busySet = busyRef.current;

    Promise.resolve().then(async () => {
      if (!active) return;
      await refresh();
    });

    return () => {
      active = false;
      // Invalidate in-flight reads/mutations for the previous session.
      sessionVersionRef.current += 1;
      refreshIdRef.current += 1;
      const prefix = `${sessionKey}:`;
      for (const key of Array.from(busySet)) {
        if (key.startsWith(prefix)) busySet.delete(key);
      }
      setBusyKeys((prev) => {
        const next = new Set(
          Array.from(prev).filter((key) => !key.startsWith(prefix))
        );
        return next.size === prev.size ? prev : next;
      });
    };
  }, [refresh, sessionKey]);

  const items = useMemo(
    () => (state?.sessionKey === sessionKey ? state.items : []),
    [sessionKey, state]
  );

  const effectiveItems = useMemo(
    () =>
      sessionKey
        ? items.map((item) => ({
            ...item,
            stock: quotesBySymbol[item.stock.symbol] ?? item.stock,
          }))
        : [],
    [items, quotesBySymbol, sessionKey]
  );

  const symbolSet = useMemo(
    () => new Set(effectiveItems.map((item) => item.stock.symbol)),
    [effectiveItems]
  );

  const busySymbols = useMemo(() => {
    const result = new Set<string>();
    if (!sessionKey) return result;
    const prefix = `${sessionKey}:`;
    for (const key of busyKeys) {
      if (key.startsWith(prefix)) result.add(key.slice(prefix.length));
    }
    return result;
  }, [busyKeys, sessionKey]);

  const beginBusy = useCallback((key: string): boolean => {
    if (busyRef.current.has(key)) return false;
    busyRef.current.add(key);
    setBusyKeys((prev) => new Set(prev).add(key));
    return true;
  }, []);

  const endBusy = useCallback((key: string) => {
    busyRef.current.delete(key);
    setBusyKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const addStock = useCallback(
    async (symbol: string): Promise<boolean> => {
      if (!token || !sessionKey) return false;
      const normalized = symbol.trim().toUpperCase();
      if (!normalized) return false;
      const busyKey = `${sessionKey}:${normalized}`;
      if (!beginBusy(busyKey)) return false;

      const version = sessionVersionRef.current;
      setError(null);
      try {
        const res = await apiFetch<{ item: WatchlistItem }>("/api/watchlist", {
          method: "POST",
          token,
          body: JSON.stringify({ symbol: normalized }),
        });
        if (version !== sessionVersionRef.current) return false;
        // A refresh started before this mutation could resolve with the old
        // list, so invalidate it and merge the server-confirmed item.
        refreshIdRef.current += 1;
        setLoading(false);
        setState((prev) => {
          const prevItems =
            prev && prev.sessionKey === sessionKey ? prev.items : [];
          const exists = prevItems.some(
            (i) => i.stock.symbol === res.item.stock.symbol
          );
          return {
            sessionKey,
            items: exists
              ? prevItems.map((i) =>
                  i.stock.symbol === res.item.stock.symbol ? res.item : i
                )
              : [res.item, ...prevItems],
          };
        });
        return true;
      } catch (err) {
        if (version !== sessionVersionRef.current) return false;
        setError({
          sessionKey,
          message:
            err instanceof Error
              ? err.message
              : "Failed to add stock to watchlist.",
        });
        return false;
      } finally {
        endBusy(busyKey);
      }
    },
    [beginBusy, endBusy, sessionKey, token]
  );

  const removeStock = useCallback(
    async (symbol: string): Promise<boolean> => {
      if (!token || !sessionKey) return false;
      const normalized = symbol.trim().toUpperCase();
      if (!normalized) return false;
      const busyKey = `${sessionKey}:${normalized}`;
      if (!beginBusy(busyKey)) return false;

      const version = sessionVersionRef.current;
      setError(null);
      try {
        await apiFetch<{ symbol: string; removed: boolean }>(
          `/api/watchlist/${encodeURIComponent(normalized)}`,
          {
            method: "DELETE",
            token,
          }
        );
        if (version !== sessionVersionRef.current) return false;
        refreshIdRef.current += 1;
        setLoading(false);
        setState((prev) => {
          const prevItems =
            prev && prev.sessionKey === sessionKey ? prev.items : [];
          return {
            sessionKey,
            items: prevItems.filter(
              (item) => item.stock.symbol !== normalized
            ),
          };
        });
        return true;
      } catch (err) {
        if (version !== sessionVersionRef.current) return false;
        setError({
          sessionKey,
          message:
            err instanceof Error
              ? err.message
              : "Failed to remove stock from watchlist.",
        });
        return false;
      } finally {
        endBusy(busyKey);
      }
    },
    [beginBusy, endBusy, sessionKey, token]
  );

  const toggleStock = useCallback(
    async (symbol: string): Promise<boolean> => {
      const normalized = symbol.trim().toUpperCase();
      if (symbolSet.has(normalized)) {
        return removeStock(normalized);
      }
      return addStock(normalized);
    },
    [addStock, removeStock, symbolSet]
  );

  return {
    items: effectiveItems,
    symbolSet,
    loading: sessionKey ? loading : false,
    busySymbols,
    error: error?.sessionKey === sessionKey ? error.message : null,
    refresh,
    addStock,
    removeStock,
    toggleStock,
  };
}
