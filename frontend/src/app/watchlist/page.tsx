"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatPKR } from "@/data/mockDashboard";
import { useStocks } from "@/hooks/useStocks";
import { useWatchlist } from "@/hooks/useWatchlist";
import { formatVolume } from "@/lib/format";

export default function WatchlistPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { stocks } = useStocks();
  const {
    items,
    symbolSet,
    loading,
    busySymbols,
    error,
    addStock,
    removeStock,
  } = useWatchlist();
  const [selectedToAdd, setSelectedToAdd] = useState<string>("");

  const availableToAdd = stocks.filter((s) => !symbolSet.has(s.symbol));
  const effectiveSelectedToAdd = availableToAdd.some(
    (s) => s.symbol === selectedToAdd
  )
    ? selectedToAdd
    : "";
  const targetToAdd =
    effectiveSelectedToAdd || availableToAdd[0]?.symbol || "";
  const addingTarget = targetToAdd ? busySymbols.has(targetToAdd) : false;

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetToAdd) return;
    const added = await addStock(targetToAdd);
    if (added) setSelectedToAdd("");
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-6">
          <h1 className="text-xl font-bold text-slate-900">
            Personal PSX Watchlist
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sign in or create an account to save Pakistani stocks to your
            personal PostgreSQL watchlist.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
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
            <Link
              href="/stocks"
              className="rounded-lg px-4 py-2 text-sm font-semibold text-blue-700 hover:underline"
            >
              Browse Market Stocks →
            </Link>
          </div>
        </div>

        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
            Featured Simulated PSX Stocks
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stocks.slice(0, 6).map((stock) => {
              const isUp = stock.change >= 0;
              return (
                <Link
                  key={stock.symbol}
                  href={`/stocks/${stock.symbol}`}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-blue-300"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-base font-bold text-slate-900">
                        {stock.symbol}
                      </div>
                      <div className="text-xs text-slate-500">{stock.name}</div>
                    </div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {stock.sector}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between font-mono">
                    <span className="text-lg font-bold text-slate-900">
                      {formatPKR(stock.price)}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        isUp ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {isUp ? "+" : ""}
                      {stock.change.toFixed(2)} ({isUp ? "+" : ""}
                      {stock.changePercent.toFixed(2)}%)
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-3 py-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            My Watchlist
          </h1>
          <p className="text-sm text-slate-500">
            Track your saved Pakistani equities with simulated OHLC quotes
            persisted in PostgreSQL.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {availableToAdd.length > 0 && (
            <form
              onSubmit={handleQuickAdd}
              className="flex w-full items-center gap-2 sm:w-auto"
            >
              <select
                value={targetToAdd}
                onChange={(e) => setSelectedToAdd(e.target.value)}
                aria-label="Select stock to add to watchlist"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none sm:flex-none"
              >
                {availableToAdd.map((s) => (
                  <option key={s.symbol} value={s.symbol}>
                    {s.symbol} — {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!targetToAdd || addingTarget}
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {addingTarget ? "Adding..." : "+ Add"}
              </button>
            </form>
          )}
          <Link
            href="/stocks"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Browse All
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading your saved watchlist...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <h2 className="text-base font-bold text-slate-900">
            Your watchlist is empty
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Add simulated PSX stocks below or explore the full market catalog.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {stocks.slice(0, 6).map((s) => (
              <button
                key={s.symbol}
                type="button"
                disabled={busySymbols.has(s.symbol)}
                onClick={() => {
                  void addStock(s.symbol);
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60"
              >
                + {s.symbol}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ id, stock }) => {
            const isUp = stock.change > 0;
            const isDown = stock.change < 0;
            const isBusy = busySymbols.has(stock.symbol);

            return (
              <div
                key={id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-blue-300"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/stocks/${stock.symbol}`}
                      className="min-w-0 group"
                    >
                      <div className="text-base font-bold text-slate-900 group-hover:text-blue-600">
                        {stock.symbol}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {stock.name}
                      </div>
                    </Link>
                    <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {stock.sector}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between font-mono">
                    <span className="text-lg font-bold text-slate-900">
                      {formatPKR(stock.price)}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        isUp
                          ? "text-emerald-600"
                          : isDown
                          ? "text-rose-600"
                          : "text-slate-500"
                      }`}
                    >
                      {isUp ? "+" : ""}
                      {stock.change.toFixed(2)} ({isUp ? "+" : ""}
                      {stock.changePercent.toFixed(2)}%)
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>
                      Range: {stock.low.toFixed(2)} – {stock.high.toFixed(2)}
                    </span>
                    <span>Vol: {formatVolume(stock.volume)}</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <Link
                    href={`/stocks/${stock.symbol}`}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Chart &amp; Trade →
                  </Link>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void removeStock(stock.symbol);
                    }}
                    className="rounded px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    {isBusy ? "Removing..." : "Remove"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
