"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import { OrderAvailability } from "@/types/order";

interface AvailabilityState {
  key: string;
  availability: OrderAvailability;
}

interface AvailabilityError {
  key: string;
  message: string;
}

export function useOrderAvailability(symbol: string) {
  const { user, token } = useAuth();
  const { marketStatus, lastOrderEvent } = useRealtime();
  const sessionKey =
    user && token && symbol ? `${user.id}:${token}:${symbol}` : null;
  const [state, setState] = useState<AvailabilityState | null>(null);
  const [error, setError] = useState<AvailabilityError | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!token || !symbol || !sessionKey) return;

    const requestId = ++requestIdRef.current;
    const isCurrent = () => requestId === requestIdRef.current;
    setLoading(true);
    try {
      const data = await apiFetch<OrderAvailability>(
        `/api/orders/availability/${encodeURIComponent(symbol)}`,
        { token }
      );
      if (!isCurrent()) return;
      setState({ key: sessionKey, availability: data });
      setError(null);
    } catch (err) {
      if (!isCurrent()) return;
      // Keep the last confirmed availability for this same symbol/user, but
      // surface the refresh failure so the ticket can warn about stale data.
      setError({
        key: sessionKey,
        message:
          err instanceof Error
            ? err.message
            : "Failed to refresh order availability.",
      });
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [sessionKey, symbol, token]);

  useEffect(() => {
    if (!sessionKey) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      await refresh();
    });

    return () => {
      active = false;
      // Invalidate any prior symbol/session response.
      requestIdRef.current += 1;
    };
  }, [lastOrderEvent, marketStatus, refresh, sessionKey]);

  return {
    availability:
      state?.key === sessionKey ? state.availability : null,
    loading: sessionKey ? loading : false,
    error: error?.key === sessionKey ? error.message : null,
    refresh,
  };
}
