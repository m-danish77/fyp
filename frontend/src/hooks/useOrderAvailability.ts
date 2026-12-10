"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import { OrderAvailability } from "@/types/order";

export function useOrderAvailability(symbol: string) {
  const { user, token } = useAuth();
  const { marketStatus } = useRealtime();
  const [availability, setAvailability] = useState<OrderAvailability | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(false);

  const refresh = useCallback(async () => {
    if (!token || !symbol) return;

    setLoading(true);
    try {
      const data = await apiFetch<OrderAvailability>(
        `/api/orders/availability/${encodeURIComponent(symbol)}`,
        { token }
      );
      setAvailability(data);
    } catch {
      // Keep prior state or null if unavailable.
    } finally {
      setLoading(false);
    }
  }, [symbol, token]);

  useEffect(() => {
    if (!user || !token || !symbol) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      await refresh();
    });

    return () => {
      active = false;
    };
  }, [marketStatus, refresh, symbol, token, user]);

  return {
    availability: user && token ? availability : null,
    loading: user && token ? loading : false,
    refresh,
  };
}
