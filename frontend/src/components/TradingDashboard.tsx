"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { OrderBookPanel } from "@/components/OrderBookPanel";
import { OrderTicketPanel } from "@/components/OrderTicketPanel";
import { PriceChart } from "@/components/PriceChart";
import { TimeframeSelector } from "@/components/TimeframeSelector";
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
import { formatVolume, getChangeDirection } from "@/lib/format";
import { ChartTimeframe, OrderSide } from "@/types/market";

export function TradingDashboard() {
  const { user, account } = useAuth();
  const { stocks } = useStocks();
  const {
    symbolSet,
    busySymbols,
    error: watchlistError,
    toggleStock,
  } = useWatchlist();
  const {
    summary: portfolioSummary,
    loading: portfolioLoading,
    error: portfolioError,
    refresh: refreshPortfolio,
  } = usePortfolio();

  const [selectedSymbol, setSelectedSymbol] = useState<string>("OGDC");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterSelection, setFilterSelection] = useState<{
    sessionKey: string | null;
    mode: "all" | "watchlist";
  }>({ sessionKey: null, mode: "all" });
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("1D");
  const [orderSide, setOrderSide] = useState<OrderSide>("BUY");
  const [bookRefreshCount, setBookRefreshCount] = useState<number>(0);
  const [marketsOpen, setMarketsOpen] = useState(false);
  const mobileMarketsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeMarketsButtonRef = useRef<HTMLButtonElement | null>(null);
  const filterSessionKey = user ? user.id : null;
  const filterModeForUser =
    filterSessionKey !== null &&
    filterSelection.sessionKey === filterSessionKey
      ? filterSelection.mode
      : "all";
  const setFilterModeForUser = (mode: "all" | "watchlist") => {
    if (filterSessionKey === null) return;
    setFilterSelection({ sessionKey: filterSessionKey, mode });
  };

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
  const priceDirection = getChangeDirection(priceDiff);
  const availableCash =
    portfolioSummary?.cashBalance ?? account?.balance ?? INITIAL_VIRTUAL_CASH_PKR;
  const availableBuyingPower =
    portfolioSummary?.availableBuyingPower ??
    availableCash;
  const totalInvested = portfolioSummary?.totalInvested ?? 0;
  const totalHoldingsValue = portfolioSummary?.totalHoldingsValue ?? 0;
  const totalUnrealizedPnl = portfolioSummary?.totalUnrealizedPnl ?? 0;
  const totalUnrealizedPnlPercent =
    portfolioSummary?.totalUnrealizedPnlPercent ?? 0;
  const pnlDirection = getChangeDirection(totalUnrealizedPnl);
  const isSelectedWatched = symbolSet.has(selectedStock.symbol);

  useEffect(() => {
    if (!marketsOpen) return;

    const triggerElement = mobileMarketsTriggerRef.current;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMarketsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    // Tailwind `lg` breakpoint: when the persistent desktop sidebar appears,
    // the mobile drawer should close so focus cannot remain in a hidden overlay.
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const handleDesktopChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMarketsOpen(false);
    };
    desktopQuery.addEventListener("change", handleDesktopChange);

    const focusFrame = window.requestAnimationFrame(() => {
      closeMarketsButtonRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      desktopQuery.removeEventListener("change", handleDesktopChange);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      } else {
        triggerElement?.focus();
      }
    };
  }, [marketsOpen]);

  const handleQuickOrder = (symbol: string, side: OrderSide) => {
    setSelectedSymbol(symbol);
    setOrderSide(side);
    setMarketsOpen(false);
  };

  const sidebar = (
    <WatchlistSidebar
      stocks={stocks}
      selectedSymbol={selectedStock.symbol}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      onSelectStock={(symbol) => {
        setSelectedSymbol(symbol);
        setMarketsOpen(false);
      }}
      onQuickOrder={handleQuickOrder}
      isAuthenticated={Boolean(user)}
      watchlistSymbols={symbolSet}
      filterMode={filterModeForUser}
      onFilterModeChange={setFilterModeForUser}
      onToggleWatchlist={toggleStock}
      busySymbols={busySymbols}
      listClassName={
        marketsOpen
          ? "flex-1"
          : "max-h-72 lg:max-h-[calc(100vh-11rem)]"
      }
    />
  );

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="hidden border-r border-slate-200 bg-white lg:flex lg:w-80 lg:shrink-0 lg:flex-col">
        {sidebar}
      </div>

      <main className="min-w-0 flex-1 space-y-5 p-3 sm:p-4 md:space-y-6 md:p-6">
        {/* Mobile market picker: the full sidebar becomes a drawer below lg. */}
        <button
          ref={mobileMarketsTriggerRef}
          type="button"
          onClick={() => setMarketsOpen(true)}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left shadow-xs transition-colors hover:border-blue-300 lg:hidden"
          aria-haspopup="dialog"
          aria-expanded={marketsOpen}
          aria-controls="market-watchlist-drawer"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Markets
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-sm font-bold text-slate-900">
                {selectedStock.symbol}
              </span>
              <span className="font-mono text-sm font-semibold text-slate-700">
                {formatPKR(selectedStock.price)}
              </span>
              <span
                className={`font-mono text-xs font-semibold ${
                  priceDirection === "up"
                    ? "text-emerald-600"
                    : priceDirection === "down"
                    ? "text-rose-600"
                    : "text-slate-500"
                }`}
              >
                {priceDirection === "up" ? "+" : priceDirection === "down" ? "-" : ""}
                {Math.abs(pricePct).toFixed(2)}%
              </span>
            </div>
          </div>
          <span className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
            Browse
          </span>
        </button>
        {!user && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm">
            <p className="text-blue-950">
              Sign in or create an account to do virtual trading. You will
              receive <span className="font-semibold">Rs. 1,000,000</span> as
              the initial amount.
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
                Create account
              </Link>
            </div>
          </div>
        )}

        {watchlistError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800"
          >
            Watchlist: {watchlistError}
          </div>
        )}
        {portfolioError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
          >
            <span>Portfolio: {portfolioError}</span>
            <button
              type="button"
              onClick={() => {
                void refreshPortfolio();
              }}
              disabled={portfolioLoading}
              className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top portfolio KPI cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Available Buying Power
            </div>
            <div className="mt-1 whitespace-nowrap font-mono text-lg font-bold text-slate-900 2xl:text-xl">
              {formatPKR(availableBuyingPower)}
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
              <span>
                {user
                  ? portfolioLoading
                    ? "Syncing with PostgreSQL account..."
                    : `Cash: ${formatPKR(availableCash)}`
                  : "Demo preview balance"}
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
            <div className="mt-1 whitespace-nowrap font-mono text-lg font-bold text-slate-900 2xl:text-xl">
              {formatPKR(totalInvested)}
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
              <span>
                {user
                  ? portfolioLoading && !portfolioSummary
                    ? "Loading holdings..."
                    : `${portfolioSummary?.holdingsCount ?? 0} holdings · ${(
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
            <div className="mt-1 whitespace-nowrap font-mono text-lg font-bold text-slate-900 2xl:text-xl">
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
              className={`mt-1 whitespace-nowrap font-mono text-lg font-bold 2xl:text-xl ${
                pnlDirection === "up"
                  ? "text-emerald-600"
                  : pnlDirection === "down"
                  ? "text-rose-600"
                  : "text-slate-500"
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
              {pnlDirection === "up" ? "+" : pnlDirection === "down" ? "-" : ""}
              {Math.abs(totalUnrealizedPnlPercent).toFixed(2)}% overall
              {user && portfolioSummary && portfolioSummary.totalRealizedPnl !== 0
                ? ` · Realized: ${
                    portfolioSummary.totalRealizedPnl > 0 ? "+" : "-"
                  }${formatPKR(Math.abs(portfolioSummary.totalRealizedPnl))}`
                : ""}
            </div>
          </div>
        </section>

        {/* Selected stock chart & OHLC + Order ticket */}
        <section className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-3">
          <div className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 xl:col-span-2">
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
                      disabled={busySymbols.has(selectedStock.symbol)}
                      aria-pressed={isSelectedWatched}
                      onClick={() => {
                        void toggleStock(selectedStock.symbol);
                      }}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                        isSelectedWatched
                          ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {busySymbols.has(selectedStock.symbol)
                        ? "..."
                        : isSelectedWatched
                        ? "★ Watching"
                        : "☆ Watch"}
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-slate-500">
                  {selectedStock.name}
                </p>
              </div>

              <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:justify-end sm:gap-4">
                <Link
                  href={`/stocks/${selectedStock.symbol}`}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Full Details →
                </Link>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xl font-bold text-slate-900 sm:text-2xl">
                    {formatPKR(selectedStock.price)}
                  </div>
                  <div
                    className={`text-sm font-semibold ${
                      priceDirection === "up"
                        ? "text-emerald-600"
                        : priceDirection === "down"
                        ? "text-rose-600"
                        : "text-slate-500"
                    }`}
                  >
                    {priceDirection === "up" ? "+" : priceDirection === "down" ? "-" : ""}
                    {Math.abs(priceDiff).toFixed(2)} (
                    {priceDirection === "up" ? "+" : priceDirection === "down" ? "-" : ""}
                    {Math.abs(pricePct).toFixed(2)}%)
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {isDatabaseHistory
                  ? "Historical OHLC series · stored candles"
                  : "Simulated price model series"}
              </span>
              <TimeframeSelector
                value={timeframe}
                onChange={setTimeframe}
              />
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
                  {formatVolume(selectedStock.volume)}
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
              availableCash={availableBuyingPower}
              onOrderSuccess={() => {
                void refreshPortfolio();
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

      {marketsOpen && (
        <div
          id="market-watchlist-drawer"
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Market watchlist"
        >
          <button
            type="button"
            aria-label="Close market list"
            onClick={() => setMarketsOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-[1px]"
          />
          <div className="absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
              <span className="text-sm font-semibold text-slate-900">
                Markets
              </span>
              <button
                ref={closeMarketsButtonRef}
                type="button"
                onClick={() => setMarketsOpen(false)}
                aria-label="Close market list"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">{sidebar}</div>
          </div>
        </div>
      )}
    </div>
  );
}
