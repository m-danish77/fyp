"use client";

import { getChangeDirection } from "@/lib/format";
import { OrderSide, StockPreview } from "@/types/market";

interface WatchlistSidebarProps {
  stocks: StockPreview[];
  selectedSymbol: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSelectStock: (symbol: string) => void;
  onQuickOrder: (symbol: string, side: OrderSide) => void;
  isAuthenticated?: boolean;
  watchlistSymbols?: Set<string>;
  filterMode?: "all" | "watchlist";
  onFilterModeChange?: (mode: "all" | "watchlist") => void;
  onToggleWatchlist?: (symbol: string) => void;
  busySymbols?: Set<string>;
  /** Lets the mobile drawer use the full viewport height for the list. */
  listClassName?: string;
}

const DIRECTION_TEXT_CLASS = {
  up: "text-emerald-600",
  down: "text-rose-600",
  flat: "text-slate-500",
} as const;

export function WatchlistSidebar({
  stocks,
  selectedSymbol,
  searchQuery,
  onSearchChange,
  onSelectStock,
  onQuickOrder,
  isAuthenticated = false,
  watchlistSymbols,
  filterMode = "all",
  onFilterModeChange,
  onToggleWatchlist,
  busySymbols,
  listClassName = "max-h-72 lg:max-h-[calc(100vh-11rem)]",
}: WatchlistSidebarProps) {
  const baseStocks =
    filterMode === "watchlist" && watchlistSymbols
      ? stocks.filter((stock) => watchlistSymbols.has(stock.symbol))
      : stocks;

  const filtered = baseStocks.filter((stock) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      stock.symbol.toLowerCase().includes(q) ||
      stock.name.toLowerCase().includes(q) ||
      stock.sector.toLowerCase().includes(q)
    );
  });

  const watchlistCount = watchlistSymbols ? watchlistSymbols.size : 0;

  return (
    <aside className="flex min-h-0 w-full flex-1 flex-col bg-white">
      <div className="space-y-2 border-b border-slate-200 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Market Watchlist (PSX Sim)
          </h2>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
            {filtered.length} / {baseStocks.length}
          </span>
        </div>

        {isAuthenticated && onFilterModeChange && (
          <div
            role="group"
            aria-label="Filter market list"
            className="grid grid-cols-2 rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs"
          >
            <button
              type="button"
              aria-pressed={filterMode === "all"}
              onClick={() => onFilterModeChange("all")}
              className={`rounded py-1 font-medium transition-colors ${
                filterMode === "all"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              All PSX ({stocks.length})
            </button>
            <button
              type="button"
              aria-pressed={filterMode === "watchlist"}
              onClick={() => onFilterModeChange("watchlist")}
              className={`rounded py-1 font-medium transition-colors ${
                filterMode === "watchlist"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              My Watchlist ({watchlistCount})
            </button>
          </div>
        )}

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search symbol or company (e.g. OGDC)"
          aria-label="Search market watchlist"
          className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
        />
      </div>

      <div
        className={`min-h-0 divide-y divide-slate-100 overflow-y-auto ${listClassName}`}
      >
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            {filterMode === "watchlist" && watchlistCount === 0
              ? "Your watchlist is empty. Click ☆ on any stock to add it."
              : "No matching Pakistani stocks found."}
          </div>
        ) : (
          filtered.map((stock) => {
            const diff = stock.price - stock.previousClose;
            const pct =
              stock.previousClose > 0 ? (diff / stock.previousClose) * 100 : 0;
            const direction = getChangeDirection(diff);
            const isSelected = stock.symbol === selectedSymbol;
            const isWatched = watchlistSymbols?.has(stock.symbol) ?? false;
            const isWatchBusy = busySymbols?.has(stock.symbol) ?? false;

            return (
              <div
                key={stock.symbol}
                className={`group flex items-center gap-2 px-3 py-2.5 transition-colors ${
                  isSelected
                    ? "border-l-2 border-l-blue-600 bg-blue-50/80"
                    : "hover:bg-slate-50"
                }`}
              >
                {isAuthenticated && onToggleWatchlist && (
                  <button
                    type="button"
                    disabled={isWatchBusy}
                    aria-pressed={isWatched}
                    aria-label={
                      isWatched
                        ? `Remove ${stock.symbol} from watchlist`
                        : `Add ${stock.symbol} to watchlist`
                    }
                    title={
                      isWatched
                        ? `Remove ${stock.symbol} from watchlist`
                        : `Add ${stock.symbol} to watchlist`
                    }
                    onClick={() => {
                      void onToggleWatchlist(stock.symbol);
                    }}
                    className={`shrink-0 text-xs leading-none disabled:opacity-50 ${
                      isWatched
                        ? "text-amber-500 hover:text-amber-600"
                        : "text-slate-300 hover:text-amber-500"
                    }`}
                  >
                    {isWatchBusy ? "…" : isWatched ? "★" : "☆"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSelectStock(stock.symbol)}
                  aria-current={isSelected ? "true" : undefined}
                  aria-label={`View ${stock.symbol} details`}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">
                        {stock.symbol}
                      </span>
                      <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500">
                        PSX
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">
                      {stock.name}
                    </span>
                  </span>

                  <span className="shrink-0 text-right font-mono tabular-nums">
                    <span className="block text-sm font-semibold text-slate-900">
                      {stock.price.toFixed(2)}
                    </span>
                    <span
                      className={`block text-[11px] font-medium ${
                        DIRECTION_TEXT_CLASS[direction]
                      }`}
                    >
                      {direction === "up" ? "+" : direction === "down" ? "-" : ""}
                      {Math.abs(diff).toFixed(2)} (
                      {direction === "up" ? "+" : direction === "down" ? "-" : ""}
                      {Math.abs(pct).toFixed(2)}%)
                    </span>
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onQuickOrder(stock.symbol, "BUY")}
                    className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                    aria-label={`Buy ${stock.symbol}`}
                    title={`Buy ${stock.symbol}`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickOrder(stock.symbol, "SELL")}
                    className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                    aria-label={`Sell ${stock.symbol}`}
                    title={`Sell ${stock.symbol}`}
                  >
                    S
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
