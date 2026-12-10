"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatPKR } from "@/data/mockDashboard";
import { useStocks } from "@/hooks/useStocks";
import { useWatchlist } from "@/hooks/useWatchlist";

export default function StocksPage() {
  const [query, setQuery] = useState("");
  const [selectedSector, setSelectedSector] = useState("ALL");

  const { user } = useAuth();
  const { stocks, sectors, loading, isBackendData } = useStocks({
    search: query,
    sector: selectedSector,
  });
  const { symbolSet, busySymbol, error: watchlistError, toggleStock } =
    useWatchlist();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">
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
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search symbol, company, or sector..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm sm:w-72 focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedSector("ALL")}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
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
            onClick={() => setSelectedSector(sector)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              selectedSector === sector
                ? "bg-blue-600 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {sector}
          </button>
        ))}
      </div>

      {watchlistError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {watchlistError}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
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
            ) : stocks.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  No Pakistani stocks matched your search or sector filter.
                </td>
              </tr>
            ) : (
              stocks.map((stock) => {
                const isUp = stock.change >= 0;
                const isWatched = symbolSet.has(stock.symbol);
                const isBusy = busySymbol === stock.symbol;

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
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatPKR(stock.price)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-medium ${
                        isUp ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {isUp ? "+" : ""}
                      {stock.change.toFixed(2)} ({isUp ? "+" : ""}
                      {stock.changePercent.toFixed(2)}%)
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500">
                      {stock.low.toFixed(2)} – {stock.high.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {stock.volume.toLocaleString("en-PK")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {user ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => toggleStock(stock.symbol)}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                              isWatched
                                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {isBusy
                              ? "..."
                              : isWatched
                              ? "★ Watching"
                              : "☆ Watch"}
                          </button>
                        ) : (
                          <Link
                            href="/login"
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100"
                            title="Sign in to save to your watchlist"
                          >
                            ☆ Watch
                          </Link>
                        )}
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
    </div>
  );
}
