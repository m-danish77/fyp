"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { apiFetch } from "@/lib/api";
import {
  PortfolioHolding,
  PortfolioSummary,
  PortfolioSummaryResponse,
} from "@/types/portfolio";

export function usePortfolio() {
  const { user, token } = useAuth();
  const { quotesBySymbol, lastPortfolioEvent } = useRealtime();
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [fetchedAtMs, setFetchedAtMs] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;

    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<PortfolioSummaryResponse>(
        "/api/portfolio/summary",
        { token }
      );
      setSummary(data.summary);
      setHoldings(data.holdings);
      setFetchedAtMs(Date.now());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load portfolio."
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
  }, [refresh, token, user]);

  const baseData = useMemo(() => {
    if (!user || !token) {
      return { summary: null, holdings: [] as PortfolioHolding[] };
    }
    if (lastPortfolioEvent) {
      const eventMs = Date.parse(lastPortfolioEvent.timestamp);
      if (!Number.isNaN(eventMs) && eventMs >= fetchedAtMs) {
        return {
          summary: lastPortfolioEvent.summary,
          holdings: lastPortfolioEvent.holdings,
        };
      }
    }
    return { summary, holdings };
  }, [fetchedAtMs, holdings, lastPortfolioEvent, summary, token, user]);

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
    loading: user && token ? loading : false,
    error: user && token ? error : null,
    refresh,
  };
}
