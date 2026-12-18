"use client";

import { formatPKR } from "@/data/mockDashboard";
import type { AdminOverviewResponse } from "@/types/admin";
import { SectionBanner, type SectionMessage } from "./SectionBanner";

interface AdminOverviewTabProps {
  overview: AdminOverviewResponse | null;
  loadingOverview: boolean;
  overviewMessage: SectionMessage;
  marketMessage: SectionMessage;
  isBusy: boolean;
  busyKey: string | null;
  onRetry: () => void;
  onToggleMarket: (isMarketOpen: boolean) => void;
  onManualTick: () => void;
}

export function AdminOverviewTab({
  overview,
  loadingOverview,
  overviewMessage,
  marketMessage,
  isBusy,
  busyKey,
  onRetry,
  onToggleMarket,
  onManualTick,
}: AdminOverviewTabProps) {
  const marketOpen = overview ? overview.market.isMarketOpen : null;

  return (
    <div
      role="tabpanel"
      id="admin-panel-overview"
      aria-labelledby="admin-tab-overview"
      className="space-y-6"
    >
      <SectionBanner
        error={overviewMessage.error}
        success={overviewMessage.success}
        loadingLabel={
          loadingOverview
            ? overview
              ? "Refreshing overview..."
              : "Loading overview..."
            : null
        }
        onRetry={onRetry}
      />
      <SectionBanner
        error={marketMessage.error}
        success={marketMessage.success}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Simulated Market Controls
            </h2>
            <p className="text-xs text-slate-500">
              Toggle trading availability across all connected terminals and
              pause/resume the market tick simulator.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span
              role="status"
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                marketOpen === null
                  ? "bg-slate-100 text-slate-600"
                  : marketOpen
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
              }`}
            >
              {marketOpen === null
                ? "MARKET STATUS UNKNOWN"
                : marketOpen
                  ? "SIMULATED MARKET OPEN"
                  : "SIMULATED MARKET CLOSED"}
            </span>

            <button
              type="button"
              disabled={isBusy || loadingOverview || marketOpen === null}
              onClick={() => {
                if (marketOpen !== null) {
                  onToggleMarket(!marketOpen);
                }
              }}
              className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                marketOpen === null
                  ? "bg-slate-500"
                  : marketOpen
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              {busyKey === "market-status"
                ? "Updating..."
                : marketOpen === null
                  ? loadingOverview
                    ? "Loading Market Status..."
                    : "Market Status Unavailable"
                  : marketOpen
                    ? "Close Market"
                    : "Open Market"}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onManualTick}
              className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              {busyKey === "market-tick"
                ? "Ticking..."
                : "Trigger Simulation Tick"}
            </button>
          </div>
        </div>
      </div>

      <div
        aria-busy={loadingOverview}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Registered Users
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {overview ? overview.users.total : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview
              ? `${overview.users.active} active · ${overview.users.admins} admin(s)`
              : loadingOverview
                ? "Loading..."
                : "Unavailable"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Simulated Stocks
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {overview ? overview.stocks.total : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview
              ? `${overview.stocks.active} active · ${overview.stocks.inactive} inactive`
              : loadingOverview
                ? "Loading..."
                : "Unavailable"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Platform Orders
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {overview ? overview.orders.total : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview
              ? `${overview.orders.open} open · ${overview.orders.filled} filled`
              : loadingOverview
                ? "Loading..."
                : "Unavailable"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Executed Trades
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {overview ? overview.trades.total : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview
              ? `${overview.trades.totalVolumeShares.toLocaleString(
                  "en-PK"
                )} shares traded`
              : loadingOverview
                ? "Loading..."
                : "Unavailable"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Traded Value
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {overview ? formatPKR(overview.trades.totalVolumePkr) : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Virtual PKR turnover
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Wallet Ledger Entries
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {overview ? overview.transactions.total : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview
              ? `Mode: ${overview.market.mode}`
              : loadingOverview
                ? "Loading..."
                : "Mode: —"}
          </div>
        </div>
      </div>
    </div>
  );
}
