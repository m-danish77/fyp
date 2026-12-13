"use client";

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
  busyWatchlistSymbol?: string | null;
  /** Lets the mobile drawer use the full viewport height for the list. */
  listClassName?: string;
}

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
  busyWatchlistSymbol = null,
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
          <div className="grid grid-cols-2 rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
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
            const isUp = diff >= 0;
            const isSelected = stock.symbol === selectedSymbol;
            const isWatched = watchlistSymbols?.has(stock.symbol) ?? false;
            const isWatchBusy = busyWatchlistSymbol === stock.symbol;

            return (
              <div
                key={stock.symbol}
                onClick={() => onSelectStock(stock.symbol)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectStock(stock.symbol);
                  }
                }}
                className={`group flex cursor-pointer items-center justify-between px-3 py-2.5 transition-colors ${
                  isSelected
                    ? "border-l-2 border-l-blue-600 bg-blue-50/80"
                    : "hover:bg-slate-50"
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    {isAuthenticated && onToggleWatchlist && (
                      <button
                        type="button"
                        disabled={isWatchBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(stock.symbol);
                        }}
                        title={
                          isWatched
                            ? `Remove ${stock.symbol} from watchlist`
                            : `Add ${stock.symbol} to watchlist`
                        }
                        className={`text-xs leading-none ${
                          isWatched
                            ? "text-amber-500 hover:text-amber-600"
                            : "text-slate-300 hover:text-amber-500"
                        }`}
                      >
                        {isWatched ? "★" : "☆"}
                      </button>
                    )}
                    <span
                      className={`text-sm font-semibold ${
                        isUp ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {stock.symbol}
                    </span>
                    <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500">
                      PSX
                    </span>
                  </div>
                  <p className="truncate text-xs text-slate-500">{stock.name}</p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickOrder(stock.symbol, "BUY");
                      }}
                      className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                      title={`Buy ${stock.symbol}`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickOrder(stock.symbol, "SELL");
                      }}
                      className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                      title={`Sell ${stock.symbol}`}
                    >
                      S
                    </button>
                  </div>

                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-semibold text-slate-900">
                      {stock.price.toFixed(2)}
                    </div>
                    <div
                      className={`text-[11px] font-medium ${
                        isUp ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {isUp ? "+" : ""}
                      {diff.toFixed(2)} ({isUp ? "+" : ""}
                      {pct.toFixed(2)}%)
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
