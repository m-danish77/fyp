"use client";

import { formatPKR } from "@/data/mockDashboard";
import { formatDateTimeShort } from "@/lib/format";
import type { AdminTransactionsResponse } from "@/types/admin";
import type { TransactionType } from "@/types/wallet";
import { SectionBanner, type SectionMessage } from "./SectionBanner";

const TX_BADGES: Record<TransactionType, string> = {
  INITIAL_CREDIT: "bg-blue-50 text-blue-700",
  DEPOSIT: "bg-emerald-50 text-emerald-700",
  WITHDRAWAL: "bg-amber-50 text-amber-800",
  BUY_DEBIT: "bg-rose-50 text-rose-700",
  SELL_CREDIT: "bg-emerald-50 text-emerald-700",
};

interface AdminTransactionsTabProps {
  txData: AdminTransactionsResponse | null;
  loadingTransactions: boolean;
  message: SectionMessage;
  txTypeFilter: "" | TransactionType;
  txSearch: string;
  txPage: number;
  onRetry: () => void;
  onTxSearchChange: (value: string) => void;
  onTxTypeFilterChange: (type: "" | TransactionType) => void;
  onPageChange: (nextPage: number) => void;
}

export function AdminTransactionsTab({
  txData,
  loadingTransactions,
  message,
  txTypeFilter,
  txSearch,
  txPage,
  onRetry,
  onTxSearchChange,
  onTxTypeFilterChange,
  onPageChange,
}: AdminTransactionsTabProps) {
  return (
    <div
      role="tabpanel"
      id="admin-panel-transactions"
      aria-labelledby="admin-tab-transactions"
      className="space-y-4"
    >
      <SectionBanner
        error={message.error}
        success={message.success}
        loadingLabel={
          loadingTransactions
            ? txData
              ? "Refreshing transactions..."
              : "Loading transactions..."
            : null
        }
        onRetry={onRetry}
      />
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900">
            Virtual Ledger Audit ({txData ? txData.pagination.total : "—"})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="Search transactions by user or description"
              placeholder="Search user or description..."
              value={txSearch}
              onChange={(e) => onTxSearchChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-56"
            />
            <select
              aria-label="Filter transactions by type"
              value={txTypeFilter}
              onChange={(e) =>
                onTxTypeFilterChange(e.target.value as "" | TransactionType)
              }
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="">All Types</option>
              <option value="INITIAL_CREDIT">INITIAL_CREDIT</option>
              <option value="DEPOSIT">DEPOSIT</option>
              <option value="WITHDRAWAL">WITHDRAWAL</option>
              <option value="BUY_DEBIT">BUY_DEBIT</option>
              <option value="SELL_CREDIT">SELL_CREDIT</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[820px] divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Trader</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Description</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Balance After</th>
                <th className="px-3 py-2.5 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(txData?.transactions ?? []).map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">
                      {tx.user.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {tx.user.email}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        TX_BADGES[tx.type]
                      }`}
                    >
                      {tx.type}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {tx.description ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                    {formatPKR(tx.amount)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                    {formatPKR(tx.balanceAfter)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-500">
                    {formatDateTimeShort(tx.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {txData && txData.pagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {txData.pagination.page} of {txData.pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={txPage <= 1 || loadingTransactions}
                onClick={() => onPageChange(Math.max(1, txPage - 1))}
                className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={
                  txPage >= txData.pagination.totalPages || loadingTransactions
                }
                onClick={() => onPageChange(txPage + 1)}
                className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
