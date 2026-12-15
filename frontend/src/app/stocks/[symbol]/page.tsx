"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { OrderBookPanel } from "@/components/OrderBookPanel";
import { OrderTicketPanel } from "@/components/OrderTicketPanel";
import { PriceChart } from "@/components/PriceChart";
import { TimeframeSelector } from "@/components/TimeframeSelector";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { FALLBACK_STOCKS, formatPKR } from "@/data/mockDashboard";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useStockHistory } from "@/hooks/useStockHistory";
import { toMarketQuote } from "@/hooks/useStocks";
import { useWatchlist } from "@/hooks/useWatchlist";
import { ApiError, apiFetch } from "@/lib/api";
import { getTimeframeLabel, getTooltipLabel } from "@/lib/chart";
import { formatVolume, getChangeDirection } from "@/lib/format";
import {
  ChartTimeframe,
  MarketQuote,
  OrderSide,
  StockDetailResponse,
} from "@/types/market";

function decodeSymbolParam(raw: string | undefined): string {
  if (!raw) return "OGDC";
  try {
    return decodeURIComponent(raw).toUpperCase();
  } catch {
    return raw.toUpperCase();
  }
}

function StockDetailsContent() {
  const params = useParams<{ symbol: string }>();
  const symbolParam = decodeSymbolParam(params?.symbol);
  const { user } = useAuth();
  const { quotesBySymbol } = useRealtime();
  const { symbolSet, busySymbols, toggleStock } = useWatchlist();
  const { summary: portfolioSummary, refresh: refreshPortfolio } =
    usePortfolio();

  const [fetchedStock, setFetchedStock] = useState<MarketQuote | null>(null);
  const [loadingStock, setLoadingStock] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [usingFallbackQuote, setUsingFallbackQuote] = useState<boolean>(false);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("1M");
  const [orderSide, setOrderSide] = useState<OrderSide>("BUY");
  const [bookRefreshCount, setBookRefreshCount] = useState<number>(0);

  const stock = fetchedStock
    ? quotesBySymbol[fetchedStock.symbol] ?? fetchedStock
    : null;

  useEffect(() => {
    let active = true;
    const requestedSymbol = symbolParam;

    async function loadStock() {
      setFetchedStock(null);
      setLoadingStock(true);
      setNotFound(false);
      setLoadError(null);
      setUsingFallbackQuote(false);
      try {
        const res = await apiFetch<StockDetailResponse>(
          `/api/stocks/${encodeURIComponent(requestedSymbol)}`
        );
        if (!active) return;
        if (res.stock.symbol.toUpperCase() !== requestedSymbol) {
          throw new Error("Received a quote for a different symbol.");
        }
        setFetchedStock(res.stock);
      } catch (err) {
        if (!active) return;
        setFetchedStock(null);
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
          return;
        }
        const message =
          err instanceof Error ? err.message : "Failed to load stock quote.";
        const fallback = FALLBACK_STOCKS.find(
          (s) => s.symbol === requestedSymbol
        );
        if (fallback) {
          setFetchedStock(toMarketQuote(fallback));
          setUsingFallbackQuote(true);
          setLoadError(
            `Live market service unavailable (${message}). Showing a cached demo quote; prices may be stale.`
          );
        } else {
          setLoadError(message);
        }
      } finally {
        if (active) setLoadingStock(false);
      }
    }

    void loadStock();
    return () => {
      active = false;
    };
  }, [reloadKey, symbolParam]);

  const {
    candles,
    loading: loadingHistory,
    isDatabaseHistory,
    error: historyError,
    usingFallback: usingFallbackHistory,
  } = useStockHistory(stock ?? undefined, timeframe);

  const retryLoad = () => setReloadKey((key) => key + 1);

  if (loadingStock && !stock) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-14 text-center text-sm text-slate-500">
        Loading simulated quote for {symbolParam}...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
          <h1 className="text-lg font-bold text-slate-900">
            Stock &ldquo;{symbolParam}&rdquo; not found
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            This symbol is not listed in the simulated PSX equity catalog.
          </p>
          <Link
            href="/stocks"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Browse All Stocks
          </Link>
        </div>
      </div>
    );
  }

  if (!stock || !fetchedStock) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-8 text-rose-800"
        >
          <h1 className="text-lg font-bold">
            Could not load &ldquo;{symbolParam}&rdquo;
          </h1>
          <p className="mt-1 text-sm">
            {loadError ?? "The stock quote is currently unavailable."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={retryLoad}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Retry
            </button>
            <Link
              href="/stocks"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Browse All Stocks
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const changeDirection = getChangeDirection(stock.change);
  const isPositive = changeDirection === "up";
  const isNegative = changeDirection === "down";
  const changeTone = isPositive
    ? "text-emerald-600"
    : isNegative
    ? "text-rose-600"
    : "text-slate-500";
  const isWatched = symbolSet.has(stock.symbol);
  const isWatchBusy = busySymbols.has(stock.symbol);
  const recentCandles = [...candles].reverse().slice(0, 10);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-6 sm:space-y-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/stocks" className="hover:text-blue-600">
            Stocks
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-700">{stock.symbol}</span>
        </div>

        {user ? (
          <button
            type="button"
            disabled={isWatchBusy}
            aria-pressed={isWatched}
            onClick={() => toggleStock(stock.symbol)}
            className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
              isWatched
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {isWatchBusy
              ? "Updating..."
              : isWatched
              ? "★ Saved in Watchlist"
              : "☆ Add to Watchlist"}
          </button>
        ) : (
          <Link
            href="/login"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Sign in to Save to Watchlist
          </Link>
        )}
      </div>

      {usingFallbackQuote && loadError && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={retryLoad}
            disabled={loadingStock}
            className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            {loadingStock ? "Retrying..." : "Retry live quote"}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">
                  {stock.symbol}
                </h1>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {stock.sector}
                </span>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                  SIMULATED
                </span>
              </div>
              <p className="mt-0.5 text-sm text-slate-500">{stock.name}</p>
            </div>

            <div className="text-right font-mono tabular-nums">
              <div className="text-2xl font-bold text-slate-900">
                {formatPKR(stock.price)}
              </div>
              <div
                className={`text-sm font-semibold ${changeTone}`}
              >
                {isPositive ? "+" : ""}
                {stock.change.toFixed(2)} ({isPositive ? "+" : ""}
                {stock.changePercent.toFixed(2)}%)
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              {isDatabaseHistory
                ? "Stored simulated candles · PostgreSQL price history"
                : "Simulated price model series"}
            </span>
            <TimeframeSelector value={timeframe} onChange={setTimeframe} />
          </div>

          <PriceChart
            symbol={stock.symbol}
            candles={candles}
            timeframe={timeframe}
            loading={loadingHistory}
            referencePrice={stock.previousClose}
          />
          {historyError && (
            <p role="alert" className="text-xs text-rose-600">
              Price history unavailable: {historyError}
            </p>
          )}
          {usingFallbackHistory && !historyError && (
            <p role="status" className="text-xs text-amber-700">
              Live backend unreachable — showing simulated model candles.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Open</div>
              <div className="font-mono text-sm font-semibold">
                {stock.open.toFixed(2)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">High</div>
              <div className="font-mono text-sm font-semibold text-emerald-700">
                {stock.high.toFixed(2)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Low</div>
              <div className="font-mono text-sm font-semibold text-rose-700">
                {stock.low.toFixed(2)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Prev. Close</div>
              <div className="font-mono text-sm font-semibold">
                {stock.previousClose.toFixed(2)}
              </div>
            </div>
            <div className="col-span-2 rounded-lg bg-slate-50 p-3 sm:col-span-1">
              <div className="text-[11px] text-slate-500">Volume</div>
              <div className="font-mono text-sm font-semibold">
                {formatVolume(stock.volume)}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-start-3 lg:row-span-2 lg:row-start-1">
          <OrderTicketPanel
            key={stock.symbol}
            stock={stock}
            side={orderSide}
            onSideChange={setOrderSide}
            availableCash={portfolioSummary?.availableBuyingPower}
            onOrderSuccess={() => {
              refreshPortfolio();
              setBookRefreshCount((c) => c + 1);
            }}
          />
          <OrderBookPanel
            symbol={stock.symbol}
            currentPrice={stock.price}
            refreshTrigger={bookRefreshCount}
          />
        </div>

        {/* Below the chart on desktop, but after the order ticket on phones so
            the primary action is not buried under ten history rows. */}
        {recentCandles.length > 0 && (
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-2 lg:col-start-1 lg:row-start-2">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Recent Simulated OHLC Sessions ({getTimeframeLabel(timeframe)})
            </h2>
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <div className="overflow-x-auto">
                <table className="hidden min-w-[560px] divide-y divide-slate-200 text-xs sm:table">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Date / Time</th>
                      <th className="px-3 py-2 text-right">Open</th>
                      <th className="px-3 py-2 text-right">High</th>
                      <th className="px-3 py-2 text-right">Low</th>
                      <th className="px-3 py-2 text-right">Close</th>
                      <th className="px-3 py-2 text-right">Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {recentCandles.map((c) => (
                      <tr key={c.recordedAt} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-3 py-2 font-sans text-slate-600">
                          {getTooltipLabel(c.recordedAt, timeframe)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {c.open.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-emerald-700">
                          {c.high.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-rose-700">
                          {c.low.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {c.close.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600">
                          {formatVolume(c.volume)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Phones show each session as a compact card: no sideways
                  scrolling and the close price is always visible. */}
              <div className="divide-y divide-slate-100 sm:hidden">
                {recentCandles.map((c) => (
                  <article key={c.recordedAt} className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-600">
                        {getTooltipLabel(c.recordedAt, timeframe)}
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {c.close.toFixed(2)}
                      </span>
                    </div>
                    <dl className="mt-1 grid grid-cols-4 gap-2 font-mono text-[11px]">
                      <div>
                        <dt className="font-sans text-slate-400">Open</dt>
                        <dd className="mt-0.5 text-slate-700">
                          {c.open.toFixed(2)}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-slate-400">High</dt>
                        <dd className="mt-0.5 text-emerald-700">
                          {c.high.toFixed(2)}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-slate-400">Low</dt>
                        <dd className="mt-0.5 text-rose-700">
                          {c.low.toFixed(2)}
                        </dd>
                      </div>
                      <div className="text-right">
                        <dt className="font-sans text-slate-400">Volume</dt>
                        <dd className="mt-0.5 text-slate-600">
                          {formatVolume(c.volume)}
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function StockDetailsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-500">
          Loading stock details...
        </div>
      }
    >
      <StockDetailsContent />
    </Suspense>
  );
}
