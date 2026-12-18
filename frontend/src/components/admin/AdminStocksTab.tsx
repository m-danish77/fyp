"use client";

import type { AdminStocksResponse } from "@/types/admin";
import type { MarketQuote } from "@/types/market";
import { SectionBanner, type SectionMessage } from "./SectionBanner";

export interface NewStockFormState {
  symbol: string;
  name: string;
  sector: string;
  currentPrice: string;
  previousClose: string;
}

interface AdminStocksTabProps {
  stocksData: AdminStocksResponse | null;
  loadingStocks: boolean;
  message: SectionMessage;
  stockSearch: string;
  newStock: NewStockFormState;
  stockEditPrices: Record<string, string>;
  stockDirtyIds: Record<string, boolean>;
  isBusy: boolean;
  busyKey: string | null;
  onRetry: () => void;
  onStockSearchChange: (value: string) => void;
  onNewStockChange: (updater: (prev: NewStockFormState) => NewStockFormState) => void;
  onCreateStock: (e: React.FormEvent) => void;
  onEditPriceChange: (stockId: string, value: string) => void;
  onUpdateStock: (
    stock: MarketQuote,
    patch: { currentPrice?: number; isActive?: boolean }
  ) => void;
  onCancelStockEdit: (stock: MarketQuote) => void;
}

export function AdminStocksTab({
  stocksData,
  loadingStocks,
  message,
  stockSearch,
  newStock,
  stockEditPrices,
  stockDirtyIds,
  isBusy,
  busyKey,
  onRetry,
  onStockSearchChange,
  onNewStockChange,
  onCreateStock,
  onEditPriceChange,
  onUpdateStock,
  onCancelStockEdit,
}: AdminStocksTabProps) {
  return (
    <div
      role="tabpanel"
      id="admin-panel-stocks"
      aria-labelledby="admin-tab-stocks"
      className="space-y-6"
    >
      <SectionBanner
        error={message.error}
        success={message.success}
        loadingLabel={
          loadingStocks
            ? stocksData
              ? "Refreshing stocks..."
              : "Loading stocks..."
            : null
        }
        onRetry={onRetry}
      />

      <form
        onSubmit={onCreateStock}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <h2 className="text-sm font-bold text-slate-900">
          Add Simulated PSX Instrument
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div>
            <label htmlFor="new-stock-symbol" className="sr-only">
              Symbol
            </label>
            <input
              id="new-stock-symbol"
              type="text"
              required
              placeholder="Symbol (e.g. MEBL)"
              value={newStock.symbol}
              onChange={(e) =>
                onNewStockChange((p) => ({ ...p, symbol: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="new-stock-name" className="sr-only">
              Company Name
            </label>
            <input
              id="new-stock-name"
              type="text"
              required
              placeholder="Company Name"
              value={newStock.name}
              onChange={(e) =>
                onNewStockChange((p) => ({ ...p, name: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="new-stock-sector" className="sr-only">
              Sector
            </label>
            <input
              id="new-stock-sector"
              type="text"
              required
              placeholder="Sector"
              value={newStock.sector}
              onChange={(e) =>
                onNewStockChange((p) => ({ ...p, sector: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="new-stock-current-price" className="sr-only">
              Current Price (PKR)
            </label>
            <input
              id="new-stock-current-price"
              type="number"
              required
              min={0.01}
              step={0.01}
              placeholder="Price (PKR)"
              value={newStock.currentPrice}
              onChange={(e) =>
                onNewStockChange((p) => ({
                  ...p,
                  currentPrice: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="new-stock-previous-close" className="sr-only">
              Previous Close (optional, PKR)
            </label>
            <input
              id="new-stock-previous-close"
              type="number"
              min={0.01}
              step={0.01}
              placeholder="Previous Close (optional)"
              value={newStock.previousClose}
              onChange={(e) =>
                onNewStockChange((p) => ({
                  ...p,
                  previousClose: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isBusy}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busyKey === "create-stock" ? "Adding..." : "Add Stock"}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900">
            Stock Instruments ({stocksData ? stocksData.stocks.length : "—"})
          </h2>
          <input
            type="text"
            aria-label="Search stocks by symbol, company, or sector"
            placeholder="Search symbol, company, sector..."
            value={stockSearch}
            onChange={(e) => onStockSearchChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-64"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[820px] divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Symbol</th>
                <th className="px-3 py-2.5">Company</th>
                <th className="px-3 py-2.5">Sector</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Simulated Price</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(stocksData?.stocks ?? []).map((s) => {
                const priceValue = stockEditPrices[s.id] ?? s.price.toFixed(2);
                const numericPrice = Number(priceValue);
                const isPriceValid =
                  priceValue.trim() !== "" &&
                  Number.isFinite(numericPrice) &&
                  numericPrice > 0;
                const isDirty = Boolean(stockDirtyIds[s.id]);
                const rowBusy = busyKey === `stock-${s.id}`;
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                      {s.symbol}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{s.name}</td>
                    <td className="px-3 py-2.5 text-slate-500">{s.sector}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          s.isActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {s.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          id={`stock-price-${s.id}`}
                          type="number"
                          min={0.01}
                          step={0.01}
                          aria-label={`Simulated price for ${s.symbol}`}
                          disabled={isBusy}
                          value={priceValue}
                          onChange={(e) =>
                            onEditPriceChange(s.id, e.target.value)
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={isBusy || !isDirty || !isPriceValid}
                          aria-label={`Save price for ${s.symbol}`}
                          onClick={() => {
                            if (isPriceValid) {
                              onUpdateStock(s, { currentPrice: numericPrice });
                            }
                          }}
                          className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                        >
                          {rowBusy ? "Saving..." : "Set"}
                        </button>
                        {isDirty && (
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Cancel price edit for ${s.symbol}`}
                            onClick={() => onCancelStockEdit(s)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          onUpdateStock(s, { isActive: !s.isActive })
                        }
                        className={`rounded border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                          s.isActive
                            ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        {rowBusy
                          ? "Updating..."
                          : s.isActive
                            ? "Disable"
                            : "Enable"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
