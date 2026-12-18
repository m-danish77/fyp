"use client";

import { formatPKR } from "@/data/mockDashboard";
import { formatDateTimeShort } from "@/lib/format";
import type { AdminOrdersResponse, AdminTradesResponse } from "@/types/admin";
import type { OrderStatus } from "@/types/order";
import { SectionBanner, type SectionMessage } from "./SectionBanner";

const ORDER_STATUS_BADGES: Record<OrderStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  OPEN: "bg-blue-50 text-blue-700 border-blue-200",
  PARTIAL: "bg-indigo-50 text-indigo-700 border-indigo-200",
  FILLED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
};

interface AdminActivityTabProps {
  activitySubTab: "orders" | "trades";
  ordersData: AdminOrdersResponse | null;
  tradesData: AdminTradesResponse | null;
  loadingActivity: boolean;
  message: SectionMessage;
  orderStatusFilter: "" | OrderStatus;
  activitySearch: string;
  activityPage: number;
  isBusy: boolean;
  busyKey: string | null;
  onRetry: () => void;
  onSubTabChange: (subTab: "orders" | "trades") => void;
  onActivitySearchChange: (value: string) => void;
  onOrderStatusFilterChange: (status: "" | OrderStatus) => void;
  onPageChange: (nextPage: number) => void;
  onCancelOrder: (orderId: string) => void;
}

export function AdminActivityTab({
  activitySubTab,
  ordersData,
  tradesData,
  loadingActivity,
  message,
  orderStatusFilter,
  activitySearch,
  activityPage,
  isBusy,
  busyKey,
  onRetry,
  onSubTabChange,
  onActivitySearchChange,
  onOrderStatusFilterChange,
  onPageChange,
  onCancelOrder,
}: AdminActivityTabProps) {
  const totalPages =
    activitySubTab === "orders"
      ? ordersData?.pagination.totalPages ?? 1
      : tradesData?.pagination.totalPages ?? 1;
  const hasMultiplePages =
    (activitySubTab === "orders" &&
      ordersData &&
      ordersData.pagination.totalPages > 1) ||
    (activitySubTab === "trades" &&
      tradesData &&
      tradesData.pagination.totalPages > 1);

  return (
    <div
      role="tabpanel"
      id="admin-panel-orders"
      aria-labelledby="admin-tab-orders"
      className="space-y-4"
    >
      <SectionBanner
        error={message.error}
        success={message.success}
        loadingLabel={
          loadingActivity
            ? (activitySubTab === "orders" ? ordersData : tradesData)
              ? "Refreshing activity..."
              : "Loading activity..."
            : null
        }
        onRetry={onRetry}
      />
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Activity type"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            {(["orders", "trades"] as const).map((sub) => (
              <button
                key={sub}
                id={`activity-tab-${sub}`}
                type="button"
                role="tab"
                aria-selected={activitySubTab === sub}
                aria-controls="activity-panel"
                onClick={() => onSubTabChange(sub)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                  activitySubTab === sub
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {sub === "orders" ? "All Orders" : "Executed Trades"}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="Search orders or trades by user or symbol"
              placeholder="Search user or symbol..."
              value={activitySearch}
              onChange={(e) => onActivitySearchChange(e.target.value)}
              className="w-52 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            {activitySubTab === "orders" && (
              <select
                aria-label="Filter orders by status"
                value={orderStatusFilter}
                onChange={(e) =>
                  onOrderStatusFilterChange(e.target.value as "" | OrderStatus)
                }
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="OPEN">OPEN</option>
                <option value="PENDING">PENDING</option>
                <option value="PARTIAL">PARTIAL</option>
                <option value="FILLED">FILLED</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            )}
          </div>
        </div>

        <div
          id="activity-panel"
          role="tabpanel"
          aria-labelledby={`activity-tab-${activitySubTab}`}
        >
          {activitySubTab === "orders" ? (
            <div className="overflow-x-auto">
              <table className="min-w-[820px] divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Trader</th>
                    <th className="px-3 py-2.5">Symbol</th>
                    <th className="px-3 py-2.5">Side / Type</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-right">Price</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(ordersData?.orders ?? []).map((o) => {
                    const canCancel =
                      o.status === "OPEN" || o.status === "PENDING";
                    return (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">
                            {o.user.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {o.user.email}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                          {o.symbol}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-semibold ${
                              o.side === "BUY"
                                ? "text-blue-700"
                                : "text-rose-700"
                            }`}
                          >
                            {o.side}
                          </span>{" "}
                          <span className="text-slate-500">{o.orderType}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {o.filledQuantity}/{o.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          {formatPKR(
                            o.averageFillPrice ??
                              o.limitPrice ??
                              o.currentMarketPrice
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              ORDER_STATUS_BADGES[o.status]
                            }`}
                          >
                            {o.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {canCancel ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Cancel order ${o.id} for ${o.symbol}`}
                              onClick={() => onCancelOrder(o.id)}
                              className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              {busyKey === `cancel-${o.id}`
                                ? "Cancelling..."
                                : "Cancel"}
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[820px] divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Trader</th>
                    <th className="px-3 py-2.5">Symbol</th>
                    <th className="px-3 py-2.5">Side</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-right">Fill Price</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5 text-right">Executed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(tradesData?.trades ?? []).map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {t.user.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t.user.email}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                        {t.symbol}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`font-semibold ${
                            t.side === "BUY" ? "text-blue-700" : "text-rose-700"
                          }`}
                        >
                          {t.side}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {t.quantity}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {formatPKR(t.price)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatPKR(t.totalAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-500">
                        {formatDateTimeShort(t.executedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasMultiplePages && (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {activityPage} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={activityPage <= 1 || loadingActivity}
                  onClick={() => onPageChange(Math.max(1, activityPage - 1))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={loadingActivity || activityPage >= totalPages}
                  onClick={() => onPageChange(activityPage + 1)}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
