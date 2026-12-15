"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatPKR } from "@/data/mockDashboard";
import { ApiError, apiFetch } from "@/lib/api";
import {
  TransactionType,
  WalletMutationResponse,
  WalletSummaryResponse,
  WalletTransactionItem,
  WalletTransactionsResponse,
} from "@/types/wallet";

const QUICK_AMOUNTS = [25_000, 100_000, 500_000];

const TYPE_META: Record<
  TransactionType,
  { label: string; isCredit: boolean; badgeClass: string }
> = {
  INITIAL_CREDIT: {
    label: "Starting Credit",
    isCredit: true,
    badgeClass: "bg-blue-50 text-blue-700",
  },
  DEPOSIT: {
    label: "Virtual Deposit",
    isCredit: true,
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
  WITHDRAWAL: {
    label: "Virtual Withdrawal",
    isCredit: false,
    badgeClass: "bg-rose-50 text-rose-700",
  },
  BUY_DEBIT: {
    label: "Buy Order Debit",
    isCredit: false,
    badgeClass: "bg-amber-50 text-amber-800",
  },
  SELL_CREDIT: {
    label: "Sell Order Credit",
    isCredit: true,
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
};

const DEFAULT_TYPE_META = {
  label: "Transaction",
  isCredit: false,
  badgeClass: "bg-slate-100 text-slate-700",
};

function getTypeMeta(type: TransactionType): {
  label: string;
  isCredit: boolean;
  badgeClass: string;
} {
  return Object.prototype.hasOwnProperty.call(TYPE_META, type)
    ? TYPE_META[type]
    : DEFAULT_TYPE_META;
}

function formatLedgerDate(value: string): string {
  return new Date(value).toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function FundsPage() {
  const { user, token } = useAuth();
  // Keying by session clears wallet state and aborts in-flight loads whenever
  // the signed-in user or token changes.
  return (
    <FundsContent key={user && token ? `${user.id}:${token}` : "guest"} />
  );
}

function FundsContent() {
  const { user, token, isLoading, refreshProfile } = useAuth();
  const [summary, setSummary] = useState<WalletSummaryResponse | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [typeFilter, setTypeFilter] = useState<TransactionType | "ALL">("ALL");
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<"DEPOSIT" | "WITHDRAWAL">("DEPOSIT");
  const [amountInput, setAmountInput] = useState("100000");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadRequestIdRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);

  const loadWalletData = useCallback(
    async (
      activeToken: string,
      targetPage: number,
      filter: TransactionType | "ALL"
    ) => {
      const requestId = ++loadRequestIdRef.current;
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;

      setLoadingData(true);
      setLoadError(null);
      try {
        const query = new URLSearchParams({
          page: String(targetPage),
          limit: "10",
        });
        if (filter !== "ALL") {
          query.set("type", filter);
        }

        const [walletRes, txRes] = await Promise.all([
          apiFetch<WalletSummaryResponse>("/api/wallet", {
            token: activeToken,
            signal: controller.signal,
          }),
          apiFetch<WalletTransactionsResponse>(
            `/api/wallet/transactions?${query.toString()}`,
            { token: activeToken, signal: controller.signal }
          ),
        ]);
        if (requestId !== loadRequestIdRef.current) return;

        setSummary(walletRes);
        setTransactions(txRes.transactions);
        const nextTotalPages = Math.max(1, txRes.pagination.totalPages);
        setTotalPages(nextTotalPages);
        if (targetPage > nextTotalPages) {
          setPage(nextTotalPages);
        }
      } catch (err) {
        if (
          requestId !== loadRequestIdRef.current ||
          controller.signal.aborted
        ) {
          return;
        }
        // Loader failures stay separate from transfer feedback so one cannot
        // overwrite the other.
        setLoadError(
          err instanceof ApiError
            ? err.message
            : "Unable to load virtual wallet data."
        );
      } finally {
        if (requestId === loadRequestIdRef.current) setLoadingData(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      await loadWalletData(token, page, typeFilter);
    });

    return () => {
      active = false;
      loadRequestIdRef.current += 1;
      loadAbortRef.current?.abort();
    };
  }, [loadWalletData, page, token, typeFilter]);

  useEffect(
    () => () => {
      loadRequestIdRef.current += 1;
      loadAbortRef.current?.abort();
    },
    []
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-slate-500">
        Loading virtual wallet...
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 text-center">
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
          <h1 className="text-lg font-bold text-slate-900">
            Sign in to manage your Virtual Wallet
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            View your Rs. 1,000,000 virtual starting balance, make virtual
            deposits or withdrawals, and inspect your ledger history.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFeedback(null);

    const numericAmount = Number(amountInput);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFeedback({
        kind: "error",
        text: "Please enter a positive PKR amount greater than zero.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "DEPOSIT" ? "/api/wallet/deposit" : "/api/wallet/withdraw";
      const res = await apiFetch<WalletMutationResponse>(endpoint, {
        method: "POST",
        token,
        body: JSON.stringify({
          amount: numericAmount,
          description: description.trim() || undefined,
        }),
      });

      setDescription("");
      setFeedback({
        kind: "success",
        text: `${
          mode === "DEPOSIT" ? "Deposited" : "Withdrew"
        } ${formatPKR(res.transaction.amount)}. New virtual balance: ${formatPKR(
          res.account.balance
        )}.`,
      });

      // Secondary refreshes must never turn a completed transfer into an
      // error message in the foreground form.
      try {
        await refreshProfile();
      } catch {
        // Profile refresh is non-blocking.
      }
      if (page === 1) {
        await loadWalletData(token, 1, typeFilter);
      } else {
        // Changing page triggers exactly one page-1 load via the effect.
        setPage(1);
      }
    } catch (err) {
      setFeedback({
        kind: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Virtual wallet transfer failed.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const showSummaryAmount = (value: number | undefined) =>
    summary && typeof value === "number" ? formatPKR(value) : "—";
  const balance = summary?.account.balance;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-6 sm:space-y-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Funds &amp; Virtual Wallet
          </h1>
          <p className="text-sm text-slate-500">
            Simulated PKR cash management and immutable transaction ledger (no
            real money).
          </p>
        </div>

        <Link
          href="/"
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Back to Trading Terminal
        </Link>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <span>Could not load wallet data: {loadError}</span>
          <button
            type="button"
            onClick={() => {
              if (token) void loadWalletData(token, page, typeFilter);
            }}
            disabled={loadingData}
            className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      )}

      {/* Summary KPI cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Available Virtual Cash
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-emerald-700">
            {showSummaryAmount(balance)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {(summary?.summary.reservedCash ?? 0) > 0
              ? `Withdrawable: ${formatPKR(
                  summary?.summary.withdrawableBalance ?? balance ?? 0
                )} (Reserved: ${formatPKR(
                  summary?.summary.reservedCash ?? 0
                )})`
              : "Currency: PKR (Virtual)"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Starting Balance Credited
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900">
            {showSummaryAmount(summary?.summary.totalInitialCredit)}
          </div>
          <div className="mt-1 text-xs text-slate-400">Account onboarding credit</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Total Virtual Deposits
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-blue-700">
            {showSummaryAmount(summary?.summary.totalDeposited)}
          </div>
          <div className="mt-1 text-xs text-slate-400">Added simulation capital</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Total Virtual Withdrawals
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-rose-700">
            {showSummaryAmount(summary?.summary.totalWithdrawn)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Cash removed from the simulation
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
        {/* Transfer Form */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-1">
          <div className="grid grid-cols-2 border-b border-slate-200">
            <button
              type="button"
              aria-pressed={mode === "DEPOSIT"}
              onClick={() => {
                setMode("DEPOSIT");
                setFeedback(null);
              }}
              className={`py-3 text-sm font-semibold transition-colors ${
                mode === "DEPOSIT"
                  ? "border-b-2 border-b-blue-600 bg-blue-50/60 text-blue-700"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              Add Funds
            </button>
            <button
              type="button"
              aria-pressed={mode === "WITHDRAWAL"}
              onClick={() => {
                setMode("WITHDRAWAL");
                setFeedback(null);
              }}
              className={`py-3 text-sm font-semibold transition-colors ${
                mode === "WITHDRAWAL"
                  ? "border-b-2 border-b-rose-600 bg-rose-50/60 text-rose-700"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              Withdraw
            </button>
          </div>

          <form onSubmit={handleTransfer} className="space-y-4 p-4 sm:p-5">
            {feedback && (
              <div
                role={feedback.kind === "success" ? "status" : "alert"}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  feedback.kind === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div>
              <label
                htmlFor="wallet-amount"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Amount (PKR)
              </label>
              <input
                id="wallet-amount"
                type="number"
                min={1}
                max={10_000_000}
                step="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_AMOUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountInput(String(preset))}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    +Rs. {preset.toLocaleString("en-PK")}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="wallet-note"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Note <span className="text-slate-400">(Optional)</span>
              </label>
              <input
                id="wallet-note"
                type="text"
                maxLength={200}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  mode === "DEPOSIT"
                    ? "e.g. Top up virtual margin"
                    : "e.g. Reset practice capital"
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`w-full rounded-lg py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                mode === "DEPOSIT"
                  ? "bg-blue-600 hover:bg-blue-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {submitting
                ? "Processing..."
                : mode === "DEPOSIT"
                ? "Deposit Virtual PKR"
                : "Withdraw Virtual PKR"}
            </button>
          </form>
        </section>

        {/* Transaction Ledger */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <h2 className="text-base font-semibold text-slate-900">
              Transaction Ledger
            </h2>

            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as TransactionType | "ALL");
                setPage(1);
              }}
              aria-label="Filter transaction type"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All Transactions</option>
              <option value="INITIAL_CREDIT">Starting Credit</option>
              <option value="DEPOSIT">Virtual Deposits</option>
              <option value="WITHDRAWAL">Virtual Withdrawals</option>
              <option value="BUY_DEBIT">Buy Debits</option>
              <option value="SELL_CREDIT">Sell Credits</option>
            </select>
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table
              className={`${
                transactions.length > 0 ? "min-w-[680px]" : "w-full"
              } divide-y divide-slate-200 text-sm`}
            >
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingData && transactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      Loading transactions...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      No transactions found for this filter.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => {
                    const meta = getTypeMeta(tx.type);
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                          {formatLedgerDate(tx.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          {tx.description ?? "—"}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-mono font-semibold ${
                            meta.isCredit ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {meta.isCredit ? "+" : "-"}
                          {formatPKR(tx.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-medium text-slate-800">
                          {formatPKR(tx.balanceAfter)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Phones get a stacked ledger card so the date, description and
              running balance stay visible without sideways scrolling. */}
          <div className="divide-y divide-slate-100 md:hidden">
            {loadingData && transactions.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                Loading transactions...
              </div>
            ) : transactions.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                No transactions found for this filter.
              </div>
            ) : (
              transactions.map((tx) => {
                const meta = getTypeMeta(tx.type);
                return (
                  <article key={tx.id} className="space-y-2 px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {formatLedgerDate(tx.createdAt)}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div
                          className={`font-mono text-sm font-semibold ${
                            meta.isCredit ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {meta.isCredit ? "+" : "-"}
                          {formatPKR(tx.amount)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Balance {formatPKR(tx.balanceAfter)}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600">
                      {tx.description ?? "—"}
                    </p>
                  </article>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-col gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-200 px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-md border border-slate-200 px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
