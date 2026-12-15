"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatPKR } from "@/data/mockDashboard";
import { useStocks } from "@/hooks/useStocks";
import { useWatchlist } from "@/hooks/useWatchlist";
import { formatVolume, getChangeDirection } from "@/lib/format";

const CHANGE_TEXT_CLASS = {
  up: "text-emerald-600",
  down: "text-rose-600",
  flat: "text-slate-500",
} as const;

interface StockWatchControlProps {
  symbol: string;
  isWatched: boolean;
  isBusy: boolean;
  isAuthenticated: boolean;
  onToggle: (symbol: string) => void;
}

function StockWatchControl({
  symbol,
  isWatched,
  isBusy,
  isAuthenticated,
  onToggle,
}: StockWatchControlProps) {
  if (!isAuthenticated) {
    return (
      <Link
        href="/login"
        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100"
        title="Sign in to save to your watchlist"
      >
        ☆ Watch
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={isBusy}
      onClick={() => onToggle(symbol)}
      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
        isWatched
          ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
      }`}
    >
      {isBusy ? "..." : isWatched ? "★ Watching" : "☆ Watch"}
    </button>
  );
}

const INITIAL_VISIBLE_STOCKS = 20;
const STOCKS_PAGE_SIZE = 20;

export default function StocksPage() {
  const [query, setQuery] = useState("");
  const [selectedSector, setSelectedSector] = useState("ALL");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_STOCKS);

  const { user } = useAuth();
  const {
    stocks,
    sectors,
    loading,
    isBackendData,
    error: stocksError,
    refresh: refreshStocks,
  } = useStocks({
    search: query,
    sector: selectedSector,
  });
  const { symbolSet, busySymbols, error: watchlistError, toggleStock } =
    useWatchlist();

  const visibleStocks = stocks.slice(0, visibleCount);
  const remainingStocks = stocks.length - visibleStocks.length;
  const isEmpty = !loading && stocks.length === 0;
  const emptyMessage =
    "No Pakistani stocks matched your search or sector filter.";

  const selectSector = (sector: string) => {
    setSelectedSector(sector);
    setVisibleCount(INITIAL_VISIBLE_STOCKS);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-6 sm:px-4 sm:py-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              Pakistani Market Stocks
            </h1>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              {isBackendData ? "PostgreSQL Simulated Feed" : "Offline Preview"}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Search PSX-inspired equities by symbol, company name, or sector,
            inspect simulated OHLC charts, and save stocks to your watchlist.
          </p>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(INITIAL_VISIBLE_STOCKS);
          }}
          placeholder="Search symbol, company, or sector..."
          aria-label="Search stocks"
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none sm:w-80"
        />
      </div>

      <div
        role="group"
        aria-label="Filter stocks by sector"
        className="no-scrollbar -mx-3 flex items-center gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        <button
          type="button"
          aria-pressed={selectedSector === "ALL"}
          onClick={() => selectSector("ALL")}
          className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            selectedSector === "ALL"
              ? "bg-blue-600 text-white"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          All Sectors
        </button>
        {sectors.map((sector) => (
          <button
            key={sector}
            type="button"
            aria-pressed={selectedSector === sector}
            onClick={() => selectSector(sector)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              selectedSector === sector
                ? "bg-blue-600 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {sector}
          </button>
        ))}
      </div>

      {stocksError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800"
        >
          <span>
            Showing offline preview data because live stocks could not be
            loaded: {stocksError}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={refreshStocks}
            className="rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
          >
            {loading ? "Retrying..." : "Retry"}
          </button>
        </div>
      )}

      {watchlistError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700"
        >
          {watchlistError}
        </div>
      )}

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs md:block">
        <table className="min-w-[1024px] divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Symbol</th>
              <th className="px-4 py-3">Company</th>
              <th className="px-4 py-3">Sector</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3 text-right">Change</th>
              <th className="px-4 py-3 text-right">Day Range</th>
              <th className="px-4 py-3 text-right">Volume</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && stocks.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  Loading simulated Pakistani equities...
                </td>
              </tr>
            ) : isEmpty ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              visibleStocks.map((stock) => {
                const direction = getChangeDirection(stock.change);
                const sign =
                  direction === "up" ? "+" : direction === "down" ? "-" : "";
                return (
                  <tr key={stock.symbol} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <Link
                        href={`/stocks/${stock.symbol}`}
                        className="text-blue-600 hover:underline"
                      >
                        {stock.symbol}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{stock.name}</td>
                    <td className="px-4 py-3 text-slate-500">{stock.sector}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatPKR(stock.price)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-mono font-medium ${CHANGE_TEXT_CLASS[direction]}`}
                    >
                      {sign}
                      {Math.abs(stock.change).toFixed(2)} ({sign}
                      {Math.abs(stock.changePercent).toFixed(2)}%)
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-slate-500">
                      {stock.low.toFixed(2)} – {stock.high.toFixed(2)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-600">
                      {formatVolume(stock.volume)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <StockWatchControl
                          symbol={stock.symbol}
                          isWatched={symbolSet.has(stock.symbol)}
                          isBusy={busySymbols.has(stock.symbol)}
                          isAuthenticated={Boolean(user)}
                          onToggle={(symbol) => {
                            void toggleStock(symbol);
                          }}
                        />
                        <Link
                          href={`/stocks/${stock.symbol}`}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          View
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="space-y-3 md:hidden">
        {loading && stocks.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading simulated Pakistani equities...
          </div>
        ) : isEmpty ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {emptyMessage}
          </div>
        ) : (
          visibleStocks.map((stock) => {
            const direction = getChangeDirection(stock.change);
            const sign =
              direction === "up" ? "+" : direction === "down" ? "-" : "";
            return (
              <article
                key={stock.symbol}
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/stocks/${stock.symbol}`}
                      className="text-sm font-bold text-blue-600 hover:underline"
                    >
                      {stock.symbol}
                    </Link>
                    <div className="truncate text-xs text-slate-500">
                      {stock.name}
                    </div>
                  </div>
                  <StockWatchControl
                    symbol={stock.symbol}
                    isWatched={symbolSet.has(stock.symbol)}
                    isBusy={busySymbols.has(stock.symbol)}
                    isAuthenticated={Boolean(user)}
                    onToggle={(symbol) => {
                      void toggleStock(symbol);
                    }}
                  />
                </div>

                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <div className="font-mono text-lg font-bold text-slate-900">
                      {formatPKR(stock.price)}
                    </div>
                    <div
                      className={`font-mono text-xs font-semibold ${CHANGE_TEXT_CLASS[direction]}`}
                    >
                      {sign}
                      {Math.abs(stock.change).toFixed(2)} ({sign}
                      {Math.abs(stock.changePercent).toFixed(2)}%)
                    </div>
                  </div>
                  <Link
                    href={`/stocks/${stock.symbol}`}
                    className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View details
                  </Link>
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                  <div>
                    <dt className="text-slate-400">Day range</dt>
                    <dd className="mt-0.5 font-mono text-slate-700">
                      {stock.low.toFixed(2)} – {stock.high.toFixed(2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Volume</dt>
                    <dd className="mt-0.5 font-mono text-slate-700">
                      {formatVolume(stock.volume)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-slate-400">Sector</dt>
                    <dd className="mt-0.5 truncate text-slate-700" title={stock.sector}>
                      {stock.sector}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })
        )}
      </div>

      {stocks.length > INITIAL_VISIBLE_STOCKS && (
        <div className="flex flex-col items-center gap-2 text-xs text-slate-500">
          <span>
            Showing {visibleStocks.length} of {stocks.length} stocks
          </span>
          {remainingStocks > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + STOCKS_PAGE_SIZE)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
            >
              Show {Math.min(STOCKS_PAGE_SIZE, remainingStocks)} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
