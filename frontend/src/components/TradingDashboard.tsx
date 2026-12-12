"use client";

import Link from "next/link";
import { useState } from "react";
import { OrderBookPanel } from "@/components/OrderBookPanel";
import { OrderTicketPanel } from "@/components/OrderTicketPanel";
import { PriceChart } from "@/components/PriceChart";
import { WatchlistSidebar } from "@/components/WatchlistSidebar";
import { useAuth } from "@/context/AuthContext";
import {
  FALLBACK_STOCKS,
  formatPKR,
  INITIAL_VIRTUAL_CASH_PKR,
} from "@/data/mockDashboard";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useStockHistory } from "@/hooks/useStockHistory";
import { toMarketQuote, useStocks } from "@/hooks/useStocks";
import { useWatchlist } from "@/hooks/useWatchlist";
import { ChartTimeframe, OrderSide } from "@/types/market";

export function TradingDashboard() {
  const { user, account } = useAuth();
  const { stocks } = useStocks();
  const {
    symbolSet,
    busySymbol,
    toggleStock,
  } = useWatchlist();
  const { summary: portfolioSummary, refresh: refreshPortfolio } =
    usePortfolio();

  const [selectedSymbol, setSelectedSymbol] = useState<string>("OGDC");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterMode, setFilterMode] = useState<"all" | "watchlist">("all");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("1D");
  const [orderSide, setOrderSide] = useState<OrderSide>("BUY");
  const [bookRefreshCount, setBookRefreshCount] = useState<number>(0);

  const selectedStock =
    stocks.find((s) => s.symbol === selectedSymbol) ??
    stocks[0] ??
    toMarketQuote(FALLBACK_STOCKS[0]);
  const {
    candles,
    loading: loadingHistory,
    isDatabaseHistory,
  } = useStockHistory(selectedStock, timeframe);

  const priceDiff = selectedStock.price - selectedStock.previousClose;
  const pricePct =
    selectedStock.previousClose > 0
      ? (priceDiff / selectedStock.previousClose) * 100
      : 0;
  const isPositive = priceDiff >= 0;
  const availableCash =
    portfolioSummary?.cashBalance ?? account?.balance ?? INITIAL_VIRTUAL_CASH_PKR;
  const totalInvested = portfolioSummary?.totalInvested ?? 0;
  const totalHoldingsValue = portfolioSummary?.totalHoldingsValue ?? 0;
  const totalUnrealizedPnl = portfolioSummary?.totalUnrealizedPnl ?? 0;
  const totalUnrealizedPnlPercent =
    portfolioSummary?.totalUnrealizedPnlPercent ?? 0;
  const pnlPositive = totalUnrealizedPnl >= 0;
  const isSelectedWatched = symbolSet.has(selectedStock.symbol);

  const handleQuickOrder = (symbol: string, side: OrderSide) => {
    setSelectedSymbol(symbol);
    setOrderSide(side);
  };

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <WatchlistSidebar
        stocks={stocks}
        selectedSymbol={selectedStock.symbol}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectStock={setSelectedSymbol}
        onQuickOrder={handleQuickOrder}
        isAuthenticated={Boolean(user)}
        watchlistSymbols={symbolSet}
        filterMode={filterMode}
        onFilterModeChange={setFilterMode}
        onToggleWatchlist={toggleStock}
        busyWatchlistSymbol={busySymbol}
      />

      <main className="flex-1 space-y-6 p-4 md:p-6">
        {!user && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm">
            <p className="text-blue-950">
              Sign in or create an account to save your{" "}
              <span className="font-semibold">Rs. 1,000,000.00</span> virtual
              wallet, watchlist, and profile in PostgreSQL.
            </p>
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-md border border-blue-300 bg-white px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Claim Rs. 1M
              </Link>
            </div>
          </div>
        )}

        {/* Top portfolio KPI cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Available Virtual Cash
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatPKR(availableCash)}
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
              <span>
                {user ? "Synced with PostgreSQL account" : "Demo preview balance"}
              </span>
              {user && (
                <Link
                  href="/funds"
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Manage Funds →
                </Link>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Invested Value
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatPKR(totalInvested)}
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
              <span>
                {user
                  ? `${portfolioSummary?.holdingsCount ?? 0} holdings · ${(
                      portfolioSummary?.totalSharesHeld ?? 0
                    ).toLocaleString("en-PK")} sh`
                  : "Sign in to track holdings"}
              </span>
              {user && (
                <Link
                  href="/portfolio"
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Portfolio →
                </Link>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Current Holdings Value
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatPKR(totalHoldingsValue)}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {user
                ? `Equity: ${formatPKR(
                    portfolioSummary?.totalEquity ?? availableCash
                  )}`
                : "Simulated market valuation"}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Total Unrealized P&amp;L
            </div>
            <div
              className={`mt-1 font-mono text-xl font-bold ${
                pnlPositive ? "text-emerald-600" : "text-rose-600"
              }`}
            >
              {totalUnrealizedPnl > 0
                ? "+"
                : totalUnrealizedPnl < 0
                ? "-"
                : ""}
              {formatPKR(Math.abs(totalUnrealizedPnl))}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {pnlPositive ? "+" : ""}
              {totalUnrealizedPnlPercent.toFixed(2)}% overall
              {user && portfolioSummary && portfolioSummary.totalRealizedPnl !== 0
                ? ` · Realized: ${
                    portfolioSummary.totalRealizedPnl > 0 ? "+" : "-"
                  }${formatPKR(Math.abs(portfolioSummary.totalRealizedPnl))}`
                : ""}
            </div>
          </div>
        </section>

        {/* Selected stock chart & OHLC + Order ticket */}
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold text-slate-900">
                    {selectedStock.symbol}
                  </h1>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {selectedStock.sector}
                  </span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                    SIMULATED
                  </span>
                  {user && (
                    <button
                      type="button"
                      disabled={busySymbol === selectedStock.symbol}
                      onClick={() => toggleStock(selectedStock.symbol)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                        isSelectedWatched
                          ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {isSelectedWatched ? "★ Watching" : "☆ Watch"}
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-slate-500">
                  {selectedStock.name}
                </p>
              </div>

              <div className="flex items-center gap-4">
                <Link
                  href={`/stocks/${selectedStock.symbol}`}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Full Details →
                </Link>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-2xl font-bold text-slate-900">
                    {formatPKR(selectedStock.price)}
                  </div>
                  <div
                    className={`text-sm font-semibold ${
                      isPositive ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {isPositive ? "+" : ""}
                    {priceDiff.toFixed(2)} ({isPositive ? "+" : ""}
                    {pricePct.toFixed(2)}%)
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {isDatabaseHistory
                  ? "Historical OHLC Series (PostgreSQL)"
                  : "Simulated Timeframe Preview"}
              </span>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                {(["1D", "1W", "1M"] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`rounded px-2.5 py-1 text-xs font-medium ${
                      timeframe === tf
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>

            <PriceChart
              symbol={selectedStock.symbol}
              candles={candles}
              timeframe={timeframe}
              loading={loadingHistory}
              referencePrice={selectedStock.previousClose}
            />

            <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-5">
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Open</div>
                <div className="font-mono text-sm font-semibold text-slate-900">
                  {selectedStock.open.toFixed(2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">High</div>
                <div className="font-mono text-sm font-semibold text-emerald-700">
                  {selectedStock.high.toFixed(2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Low</div>
                <div className="font-mono text-sm font-semibold text-rose-700">
                  {selectedStock.low.toFixed(2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Prev. Close</div>
                <div className="font-mono text-sm font-semibold text-slate-900">
                  {selectedStock.previousClose.toFixed(2)}
                </div>
              </div>
              <div className="col-span-2 rounded-lg bg-slate-50 p-2.5 sm:col-span-1">
                <div className="text-[11px] text-slate-500">Volume</div>
                <div className="font-mono text-sm font-semibold text-slate-900">
                  {(selectedStock.volume / 1_000_000).toFixed(2)}M
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <OrderTicketPanel
              key={selectedStock.symbol}
              stock={selectedStock}
              side={orderSide}
              onSideChange={setOrderSide}
              availableCash={availableCash}
              onOrderSuccess={() => {
                refreshPortfolio();
                setBookRefreshCount((c) => c + 1);
              }}
            />
            <OrderBookPanel
              symbol={selectedStock.symbol}
              currentPrice={selectedStock.price}
              refreshTrigger={bookRefreshCount}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
