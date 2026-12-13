"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TradeCard } from "@/components/TradeCard";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { formatPKR } from "@/data/mockDashboard";
import { usePortfolio } from "@/hooks/usePortfolio";
import { apiFetch } from "@/lib/api";
import { formatDateTimeShort } from "@/lib/format";
import { TradeRecord, TradesListResponse } from "@/types/order";

function formatSignedPKR(value: number): string {
  const prefix = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${prefix}${formatPKR(Math.abs(value))}`;
}

export default function PortfolioPage() {
  const { user, token, account, isLoading: authLoading } = useAuth();
  const { lastOrderEvent } = useRealtime();
  const {
    summary,
    holdings,
    loading: portfolioLoading,
    error: portfolioError,
    refresh: refreshPortfolio,
  } = usePortfolio();

  const [recentTrades, setRecentTrades] = useState<TradeRecord[]>([]);
  const [loadingTrades, setLoadingTrades] = useState<boolean>(false);

  const loadRecentTrades = useCallback(async () => {
    if (!token) return;
    setLoadingTrades(true);
    try {
      const res = await apiFetch<TradesListResponse>("/api/trades?limit=8", {
        token,
      });
      setRecentTrades(res.trades);
    } catch {
      // Non-blocking secondary feed; keep prior trades on transient errors.
    } finally {
      setLoadingTrades(false);
    }
  }, [token]);

  useEffect(() => {
    if (!user || !token) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      await loadRecentTrades();
    });

    return () => {
      active = false;
    };
  }, [loadRecentTrades, token, user]);

  useEffect(() => {
    const newTrade = lastOrderEvent?.trade;
    if (!newTrade || !user || !token) return;
    Promise.resolve().then(() => {
      setRecentTrades((prev) => {
        if (prev.some((t) => t.id === newTrade.id)) return prev;
        return [newTrade, ...prev].slice(0, 8);
      });
    });
  }, [lastOrderEvent, token, user]);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-10">
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-8 text-center">
          <h1 className="text-xl font-bold text-slate-900">
            Portfolio &amp; P&amp;L
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Sign in or create an account to track your share holdings, weighted
            average purchase prices, unrealized/realized P&amp;L, and total
            virtual equity.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const cashBalance = summary?.cashBalance ?? account?.balance ?? 0;
  const availableBuyingPower = summary?.availableBuyingPower ?? cashBalance;
  const totalInvested = summary?.totalInvested ?? 0;
  const totalHoldingsValue = summary?.totalHoldingsValue ?? 0;
  const totalSharesHeld = summary?.totalSharesHeld ?? 0;
  const totalUnrealizedPnl = summary?.totalUnrealizedPnl ?? 0;
  const totalUnrealizedPnlPercent = summary?.totalUnrealizedPnlPercent ?? 0;
  const totalRealizedPnl = summary?.totalRealizedPnl ?? 0;
  const totalDayChange = summary?.totalDayChange ?? 0;
  const totalDayChangePercent = summary?.totalDayChangePercent ?? 0;
  const totalEquity = summary?.totalEquity ?? cashBalance;

  const unrealizedUp = totalUnrealizedPnl >= 0;
  const realizedUp = totalRealizedPnl >= 0;
  const dayUp = totalDayChange >= 0;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-6 sm:space-y-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Portfolio &amp; P&amp;L
          </h1>
          <p className="text-sm text-slate-500">
            Live holdings valuation, weighted-average cost basis, and
            realized/unrealized profit &amp; loss.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={portfolioLoading || loadingTrades}
            onClick={() => {
              refreshPortfolio();
              loadRecentTrades();
            }}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {portfolioLoading ? "Refreshing..." : "Refresh"}
          </button>
          <Link
            href="/"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Open Trading Terminal
          </Link>
        </div>
      </div>

      {portfolioError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {portfolioError}
        </div>
      )}

      {/* Portfolio Summary KPI Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Total Account Equity
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {formatPKR(totalEquity)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Cash + Current Holdings Value
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Available Virtual Cash
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {formatPKR(cashBalance)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
            <span>Buying power: {formatPKR(availableBuyingPower)}</span>
            <Link
              href="/funds"
              className="font-semibold text-blue-600 hover:underline"
            >
              Funds →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Total Investment
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {formatPKR(totalInvested)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {holdings.length} active stocks ·{" "}
            {totalSharesHeld.toLocaleString("en-PK")} shares owned
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Current Portfolio Value
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {formatPKR(totalHoldingsValue)}
          </div>
          <div
            className={`mt-1 font-mono text-xs font-medium ${
              dayUp ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            Day: {formatSignedPKR(totalDayChange)} ({dayUp ? "+" : ""}
            {totalDayChangePercent.toFixed(2)}%)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Unrealized P&amp;L
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-bold ${
              unrealizedUp ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            {formatSignedPKR(totalUnrealizedPnl)}
          </div>
          <div
            className={`mt-1 font-mono text-xs font-medium ${
              unrealizedUp ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            {unrealizedUp ? "+" : ""}
            {totalUnrealizedPnlPercent.toFixed(2)}% on active holdings
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Realized P&amp;L
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-bold ${
              realizedUp ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            {formatSignedPKR(totalRealizedPnl)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Closed profit/loss from SELL trades
          </div>
        </div>
      </section>

      {/* Active Holdings Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            Active Holdings ({holdings.length})
          </h2>
          <Link
            href="/stocks"
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            Explore Stocks →
          </Link>
        </div>

        {portfolioLoading && holdings.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading holdings...
          </div>
        ) : holdings.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <h3 className="text-base font-semibold text-slate-900">
              No active holdings yet
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Buy Pakistani shares using a MARKET order from the dashboard or a
              stock page to start building your simulated portfolio.
            </p>
            <Link
              href="/stocks"
              className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Browse Simulated PSX Stocks
            </Link>
          </div>
        ) : (
          <>
            {/* Phone-friendly holding cards; the nine-column table is only
                shown from md upward where it fits without clipping. */}
            <div className="space-y-3 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0 lg:hidden">
              {holdings.map((h) => {
                const pnlUp = h.unrealizedPnl >= 0;
                const stockDayUp = h.dayChange >= 0;

                return (
                  <article
                    key={h.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/stocks/${h.symbol}`}
                          className="text-sm font-bold text-blue-600 hover:underline"
                        >
                          {h.symbol}
                        </Link>
                        <div className="mt-0.5 truncate text-xs text-slate-500">
                          {h.stockName}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div
                          className={`font-mono text-sm font-semibold ${
                            pnlUp ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {formatSignedPKR(h.unrealizedPnl)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ({pnlUp ? "+" : ""}
                          {h.unrealizedPnlPercent.toFixed(2)}%)
                        </div>
                      </div>
                    </div>

                    <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                      <div>
                        <dt className="text-slate-400">Shares</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-slate-800">
                          {h.quantity.toLocaleString("en-PK")}
                        </dd>
                      </div>
                      <div className="text-right">
                        <dt className="text-slate-400">Avg. Cost</dt>
                        <dd className="mt-0.5 font-mono text-slate-700">
                          {formatPKR(h.averagePrice)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">LTP (Day)</dt>
                        <dd className="mt-0.5 font-mono text-slate-700">
                          {formatPKR(h.currentPrice)}{" "}
                          <span
                            className={
                              stockDayUp ? "text-emerald-600" : "text-rose-600"
                            }
                          >
                            ({stockDayUp ? "+" : ""}
                            {h.dayChangePercent.toFixed(2)}%)
                          </span>
                        </dd>
                      </div>
                      <div className="text-right">
                        <dt className="text-slate-400">Market Value</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                          {formatPKR(h.currentValue)}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                      <span>
                        Invested {formatPKR(h.investedValue)} · Weight{" "}
                        {h.weightPercent.toFixed(1)}%
                      </span>
                      <Link
                        href={`/stocks/${h.symbol}`}
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Trade
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs lg:block">
              <table className="w-full min-w-[920px] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-4 py-3 text-right">Shares</th>
                    <th className="px-4 py-3 text-right">Avg. Cost</th>
                    <th className="px-4 py-3 text-right">LTP (Day)</th>
                    <th className="px-4 py-3 text-right">Invested</th>
                    <th className="px-4 py-3 text-right">Market Value</th>
                    <th className="px-4 py-3 text-right">Unrealized P&amp;L</th>
                    <th className="px-4 py-3 text-right">Weight</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {holdings.map((h) => {
                    const pnlUp = h.unrealizedPnl >= 0;
                    const stockDayUp = h.dayChange >= 0;

                    return (
                      <tr key={h.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <Link
                            href={`/stocks/${h.symbol}`}
                            className="font-semibold text-blue-600 hover:underline"
                          >
                            {h.symbol}
                          </Link>
                          <div className="text-xs text-slate-500">
                            {h.stockName}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                          {h.quantity.toLocaleString("en-PK")}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700">
                          {formatPKR(h.averagePrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          <div className="font-semibold text-slate-900">
                            {formatPKR(h.currentPrice)}
                          </div>
                          <div
                            className={`text-[11px] ${
                              stockDayUp ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {stockDayUp ? "+" : ""}
                            {h.dayChangePercent.toFixed(2)}%
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700">
                          {formatPKR(h.investedValue)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                          {formatPKR(h.currentValue)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold ${
                            pnlUp ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          <div>{formatSignedPKR(h.unrealizedPnl)}</div>
                          <div className="text-[11px] font-medium">
                            ({pnlUp ? "+" : ""}
                            {h.unrealizedPnlPercent.toFixed(2)}%)
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">
                          {h.weightPercent.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/stocks/${h.symbol}`}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Trade
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Recent Trading History */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            Recent Trading History
          </h2>
          <Link
            href="/orders"
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            Full Orders &amp; Trades →
          </Link>
        </div>

        {recentTrades.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500 shadow-xs">
            {loadingTrades
              ? "Loading trading history..."
              : "No executed trades recorded yet."}
          </div>
        )}

        {recentTrades.length > 0 && (
          <>
            <div className="space-y-3 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0 lg:hidden">
              {recentTrades.map((trade) => (
                <TradeCard key={trade.id} trade={trade} />
              ))}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs lg:block">
              <table className="w-full min-w-[640px] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Executed At</th>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-4 py-3">Side</th>
                    <th className="px-4 py-3 text-right">Quantity</th>
                    <th className="px-4 py-3 text-right">Fill Price</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTrades.map((trade) => (
                    <tr key={trade.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">
                        {formatDateTimeShort(trade.executedAt)}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        <Link
                          href={`/stocks/${trade.symbol}`}
                          className="text-blue-600 hover:underline"
                        >
                          {trade.symbol}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            trade.side === "BUY"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {trade.side}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-800">
                        {trade.quantity.toLocaleString("en-PK")}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                        {formatPKR(trade.price)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatPKR(trade.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
