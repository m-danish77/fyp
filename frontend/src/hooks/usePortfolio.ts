"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import {
  PortfolioHolding,
  PortfolioSummary,
  PortfolioSummaryResponse,
} from "@/types/portfolio";

interface PortfolioData {
  sessionKey: string;
  summary: PortfolioSummary;
  holdings: PortfolioHolding[];
  fetchedAtMs: number;
}

interface PortfolioError {
  sessionKey: string;
  message: string;
}

export function usePortfolio() {
  const { user, token } = useAuth();
  const { quotesBySymbol, lastPortfolioEvent } = useRealtime();
  const sessionKey = user && token ? `${user.id}:${token}` : null;
  const [data, setData] = useState<PortfolioData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<PortfolioError | null>(null);
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!token || !sessionKey) return;

    const requestId = ++requestIdRef.current;
    const isCurrent = () => requestId === requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PortfolioSummaryResponse>(
        "/api/portfolio/summary",
        { token }
      );
      if (!isCurrent()) return;
      setData({
        sessionKey,
        summary: res.summary,
        holdings: res.holdings,
        fetchedAtMs: Date.now(),
      });
    } catch (err) {
      if (!isCurrent()) return;
      setError({
        sessionKey,
        message:
          err instanceof Error ? err.message : "Failed to load portfolio.",
      });
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [sessionKey, token]);

  useEffect(() => {
    if (!sessionKey) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      await refresh();
    });

    return () => {
      active = false;
      // Invalidate any in-flight request from the previous session or deps.
      requestIdRef.current += 1;
    };
  }, [refresh, sessionKey]);

  const currentData = data?.sessionKey === sessionKey ? data : null;
  const currentError =
    error?.sessionKey === sessionKey ? error.message : null;

  const baseData = useMemo(() => {
    if (!sessionKey) {
      return { summary: null, holdings: [] as PortfolioHolding[] };
    }
    const fetchedAtMs = currentData?.fetchedAtMs ?? 0;
    if (lastPortfolioEvent) {
      // Compare client receive times so server/client clock skew cannot make a
      // fresh realtime snapshot appear older than an HTTP fetch.
      const eventMs =
        lastPortfolioEvent.receivedAtMs ??
        Date.parse(lastPortfolioEvent.timestamp);
      if (Number.isFinite(eventMs) && eventMs >= fetchedAtMs) {
        return {
          summary: lastPortfolioEvent.summary,
          holdings: lastPortfolioEvent.holdings,
        };
      }
    }
    return {
      summary: currentData?.summary ?? null,
      holdings: currentData?.holdings ?? [],
    };
  }, [currentData, lastPortfolioEvent, sessionKey]);

  const livePortfolio = useMemo(() => {
    const baseSummary = baseData.summary;
    const baseHoldings = baseData.holdings;
    if (!baseSummary) {
      return { summary: null, holdings: baseHoldings };
    }

    let totalHoldingsValue = 0;
    let totalDayChange = 0;
    let totalPrevValue = 0;

    const updatedHoldings = baseHoldings.map((h) => {
      const quote = quotesBySymbol[h.symbol];
      const currentPrice = quote ? quote.price : h.currentPrice;
      const previousClose = quote ? quote.previousClose : h.previousClose;
      const currentValue = Number((currentPrice * h.quantity).toFixed(2));
      const unrealizedPnl = Number((currentValue - h.investedValue).toFixed(2));
      const unrealizedPnlPercent =
        h.investedValue > 0
          ? Number(((unrealizedPnl / h.investedValue) * 100).toFixed(2))
          : 0;
      const dayChange = Number((currentPrice - previousClose).toFixed(2));
      const dayChangeValue = Number((dayChange * h.quantity).toFixed(2));
      const dayChangePercent =
        previousClose > 0
          ? Number(((dayChange / previousClose) * 100).toFixed(2))
          : 0;

      totalHoldingsValue += currentValue;
      totalDayChange += dayChangeValue;
      totalPrevValue += previousClose * h.quantity;

      return {
        ...h,
        currentPrice,
        previousClose,
        currentValue,
        unrealizedPnl,
        unrealizedPnlPercent,
        dayChange,
        dayChangeValue,
        dayChangePercent,
      };
    });

    const totalHoldingsRounded = Number(totalHoldingsValue.toFixed(2));
    const withWeights = updatedHoldings.map((h) => ({
      ...h,
      weightPercent:
        totalHoldingsRounded > 0
          ? Number(((h.currentValue / totalHoldingsRounded) * 100).toFixed(2))
          : 0,
    }));

    const totalUnrealizedPnl = Number(
      (totalHoldingsRounded - baseSummary.totalInvested).toFixed(2)
    );
    const totalUnrealizedPnlPercent =
      baseSummary.totalInvested > 0
        ? Number(
            ((totalUnrealizedPnl / baseSummary.totalInvested) * 100).toFixed(2)
          )
        : 0;
    const totalDayChangeRounded = Number(totalDayChange.toFixed(2));
    const totalDayChangePercent =
      totalPrevValue > 0
        ? Number(((totalDayChangeRounded / totalPrevValue) * 100).toFixed(2))
        : 0;
    const totalPnl = Number(
      (totalUnrealizedPnl + baseSummary.totalRealizedPnl).toFixed(2)
    );
    const totalEquity = Number(
      (baseSummary.cashBalance + totalHoldingsRounded).toFixed(2)
    );

    return {
      summary: {
        ...baseSummary,
        totalHoldingsValue: totalHoldingsRounded,
        totalUnrealizedPnl,
        totalUnrealizedPnlPercent,
        totalDayChange: totalDayChangeRounded,
        totalDayChangePercent,
        totalPnl,
        totalEquity,
      },
      holdings: withWeights,
    };
  }, [baseData, quotesBySymbol]);

  return {
    summary: livePortfolio.summary,
    holdings: livePortfolio.holdings,
    loading: sessionKey
      ? loading || (!currentData && !currentError)
      : false,
    error: sessionKey ? currentError : null,
    refresh,
  };
}
