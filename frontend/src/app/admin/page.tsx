"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatPKR } from "@/data/mockDashboard";
import { apiFetch } from "@/lib/api";
import {
  AdminOrdersResponse,
  AdminOverviewResponse,
  AdminStocksResponse,
  AdminTradesResponse,
  AdminTransactionsResponse,
  AdminUserItem,
  AdminUsersResponse,
} from "@/types/admin";
import { UserRole } from "@/types/auth";
import { MarketQuote } from "@/types/market";
import { OrderStatus } from "@/types/order";
import { TransactionType } from "@/types/wallet";

type AdminTab = "overview" | "stocks" | "users" | "orders" | "transactions";

const ORDER_STATUS_BADGES: Record<OrderStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  OPEN: "bg-blue-50 text-blue-700 border-blue-200",
  PARTIAL: "bg-indigo-50 text-indigo-700 border-indigo-200",
  FILLED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
};

const TX_BADGES: Record<TransactionType, string> = {
  INITIAL_CREDIT: "bg-blue-50 text-blue-700",
  DEPOSIT: "bg-emerald-50 text-emerald-700",
  WITHDRAWAL: "bg-amber-50 text-amber-800",
  BUY_DEBIT: "bg-rose-50 text-rose-700",
  SELL_CREDIT: "bg-emerald-50 text-emerald-700",
};

export default function AdminPage() {
  const { user, token, isLoading: authLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Overview
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(false);

  // Stocks
  const [stocksData, setStocksData] = useState<AdminStocksResponse | null>(null);
  const [stockSearch, setStockSearch] = useState<string>("");
  const [stockEditPrices, setStockEditPrices] = useState<Record<string, string>>(
    {}
  );
  const [newStock, setNewStock] = useState({
    symbol: "",
    name: "",
    sector: "Oil & Gas Exploration",
    currentPrice: "",
    previousClose: "",
  });

  // Users
  const [usersData, setUsersData] = useState<AdminUsersResponse | null>(null);
  const [userSearch, setUserSearch] = useState<string>("");
  const [userRoleFilter, setUserRoleFilter] = useState<"" | UserRole>("");
  const [usersPage, setUsersPage] = useState<number>(1);

  // Orders & Trades
  const [activitySubTab, setActivitySubTab] = useState<"orders" | "trades">(
    "orders"
  );
  const [ordersData, setOrdersData] = useState<AdminOrdersResponse | null>(null);
  const [tradesData, setTradesData] = useState<AdminTradesResponse | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<"" | OrderStatus>(
    ""
  );
  const [activitySearch, setActivitySearch] = useState<string>("");
  const [activityPage, setActivityPage] = useState<number>(1);

  // Transactions
  const [txData, setTxData] = useState<AdminTransactionsResponse | null>(null);
  const [txTypeFilter, setTxTypeFilter] = useState<"" | TransactionType>("");
  const [txSearch, setTxSearch] = useState<string>("");
  const [txPage, setTxPage] = useState<number>(1);

  const clearMessages = () => {
    setBannerMsg(null);
    setErrorMsg(null);
  };

  const loadOverview = useCallback(async () => {
    if (!token || !isAdmin) return;
    setLoadingOverview(true);
    try {
      const data = await apiFetch<AdminOverviewResponse>(
        "/api/admin/overview",
        { token }
      );
      setOverview(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load admin overview."
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [isAdmin, token]);

  const loadStocks = useCallback(async () => {
    if (!token || !isAdmin) return;
    const params = new URLSearchParams();
    if (stockSearch.trim()) params.set("search", stockSearch.trim());
    try {
      const data = await apiFetch<AdminStocksResponse>(
        `/api/admin/stocks${params.toString() ? `?${params}` : ""}`,
        { token }
      );
      setStocksData(data);
      const nextPrices: Record<string, string> = {};
      for (const s of data.stocks) {
        nextPrices[s.id] = s.price.toFixed(2);
      }
      setStockEditPrices(nextPrices);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load admin stocks."
      );
    }
  }, [isAdmin, stockSearch, token]);

  const loadUsers = useCallback(async () => {
    if (!token || !isAdmin) return;
    const params = new URLSearchParams({
      page: String(usersPage),
      limit: "15",
    });
    if (userSearch.trim()) params.set("search", userSearch.trim());
    if (userRoleFilter) params.set("role", userRoleFilter);
    try {
      const data = await apiFetch<AdminUsersResponse>(
        `/api/admin/users?${params.toString()}`,
        { token }
      );
      setUsersData(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load users."
      );
    }
  }, [isAdmin, token, userRoleFilter, userSearch, usersPage]);

  const loadActivity = useCallback(async () => {
    if (!token || !isAdmin) return;
    const params = new URLSearchParams({
      page: String(activityPage),
      limit: "15",
    });
    if (activitySearch.trim()) params.set("search", activitySearch.trim());

    try {
      if (activitySubTab === "orders") {
        if (orderStatusFilter) params.set("status", orderStatusFilter);
        const data = await apiFetch<AdminOrdersResponse>(
          `/api/admin/orders?${params.toString()}`,
          { token }
        );
        setOrdersData(data);
      } else {
        const data = await apiFetch<AdminTradesResponse>(
          `/api/admin/trades?${params.toString()}`,
          { token }
        );
        setTradesData(data);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load orders/trades."
      );
    }
  }, [
    activityPage,
    activitySearch,
    activitySubTab,
    isAdmin,
    orderStatusFilter,
    token,
  ]);

  const loadTransactions = useCallback(async () => {
    if (!token || !isAdmin) return;
    const params = new URLSearchParams({
      page: String(txPage),
      limit: "20",
    });
    if (txTypeFilter) params.set("type", txTypeFilter);
    if (txSearch.trim()) params.set("search", txSearch.trim());
    try {
      const data = await apiFetch<AdminTransactionsResponse>(
        `/api/admin/transactions?${params.toString()}`,
        { token }
      );
      setTxData(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load transactions."
      );
    }
  }, [isAdmin, token, txPage, txSearch, txTypeFilter]);

  useEffect(() => {
    if (!isAdmin || !token) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      if (activeTab === "overview") await loadOverview();
      if (activeTab === "stocks") await loadStocks();
      if (activeTab === "users") await loadUsers();
      if (activeTab === "orders") await loadActivity();
      if (activeTab === "transactions") await loadTransactions();
    });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    isAdmin,
    loadActivity,
    loadOverview,
    loadStocks,
    loadTransactions,
    loadUsers,
    token,
  ]);

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-500">
        Verifying administrator session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-8 text-center">
          <h1 className="text-xl font-bold text-slate-900">
            Admin Control Center
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in with an administrator account to manage simulated market
            controls, stocks, users, orders, and transactions.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-block rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-8 text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-rose-600">
            403 Forbidden
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            Administrator Access Required
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account (<span className="font-mono">{user.email}</span>) has
            role <span className="font-semibold">{user.role}</span> and cannot
            access platform administration controls.
          </p>
          <Link
            href="/"
            className="mt-5 inline-block rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const handleToggleMarket = async (isMarketOpen: boolean) => {
    if (!token) return;
    clearMessages();
    setBusyKey("market-status");
    try {
      await apiFetch("/api/admin/market-status", {
        method: "PATCH",
        token,
        body: JSON.stringify({ isMarketOpen }),
      });
      setBannerMsg(
        isMarketOpen
          ? "Simulated PSX market is now OPEN."
          : "Simulated PSX market is now CLOSED (new orders & ticks paused)."
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update market status."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleManualTick = async () => {
    if (!token) return;
    clearMessages();
    setBusyKey("market-tick");
    try {
      const res = await apiFetch<{
        skipped?: boolean;
        reason?: string;
        updatedCount: number;
        matchedOrdersCount: number;
      }>("/api/admin/market-tick", {
        method: "POST",
        token,
      });
      if (res.skipped) {
        setBannerMsg(`Tick skipped: ${res.reason ?? "MARKET_CLOSED"}`);
      } else {
        setBannerMsg(
          `Simulated tick complete: ${res.updatedCount} stocks updated, ${res.matchedOrdersCount} limit orders matched.`
        );
      }
      await loadOverview();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to run market tick."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    clearMessages();
    setBusyKey("create-stock");
    try {
      const currentPrice = Number(newStock.currentPrice);
      const previousClose = newStock.previousClose.trim()
        ? Number(newStock.previousClose)
        : undefined;
      await apiFetch("/api/admin/stocks", {
        method: "POST",
        token,
        body: JSON.stringify({
          symbol: newStock.symbol.trim().toUpperCase(),
          name: newStock.name.trim(),
          sector: newStock.sector.trim(),
          currentPrice,
          ...(previousClose ? { previousClose } : {}),
        }),
      });
      setBannerMsg(
        `Added simulated stock ${newStock.symbol.trim().toUpperCase()} and invalidated Redis market cache.`
      );
      setNewStock({
        symbol: "",
        name: "",
        sector: newStock.sector,
        currentPrice: "",
        previousClose: "",
      });
      await loadStocks();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to create stock."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateStock = async (
    stock: MarketQuote,
    patch: { currentPrice?: number; isActive?: boolean }
  ) => {
    if (!token) return;
    clearMessages();
    setBusyKey(`stock-${stock.id}`);
    try {
      const res = await apiFetch<{
        stock: MarketQuote;
        matchedOrdersCount: number;
      }>(`/api/admin/stocks/${stock.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(patch),
      });
      setBannerMsg(
        `Updated ${res.stock.symbol}${
          res.matchedOrdersCount > 0
            ? ` (${res.matchedOrdersCount} resting LIMIT order(s) matched)`
            : ""
        }.`
      );
      await loadStocks();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update stock."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateUser = async (
    target: AdminUserItem,
    patch: { isActive?: boolean; role?: UserRole }
  ) => {
    if (!token) return;
    clearMessages();
    setBusyKey(`user-${target.id}`);
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(patch),
      });
      setBannerMsg(`Updated user ${target.email}.`);
      await loadUsers();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update user."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleAdminCancelOrder = async (orderId: string) => {
    if (!token) return;
    clearMessages();
    setBusyKey(`cancel-${orderId}`);
    try {
      await apiFetch(`/api/admin/orders/${orderId}/cancel`, {
        method: "POST",
        token,
      });
      setBannerMsg(`Cancelled order ${orderId} and released reserved funds/shares.`);
      await loadActivity();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to cancel order."
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-3 py-6 sm:space-y-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              Admin Dashboard
            </h1>
            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">
              ADMIN ROLE
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Manage simulated PSX market status, equity instruments, trader
            accounts, orders, trades, and virtual ledger audits.
          </p>
        </div>

        <div className="no-scrollbar -mx-3 flex w-full items-center gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0">
          {(
            [
              ["overview", "Overview & Market"],
              ["stocks", "Stocks"],
              ["users", "Users"],
              ["orders", "Orders & Trades"],
              ["transactions", "Transactions"],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => {
                setActiveTab(tabKey);
                clearMessages();
              }}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                activeTab === tabKey
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {bannerMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {bannerMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* OVERVIEW & MARKET CONTROLS */}
      {activeTab === "overview" && (
        <div className="space-y-6">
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
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    overview?.market.isMarketOpen ?? true
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {overview?.market.isMarketOpen ?? true
                    ? "SIMULATED MARKET OPEN"
                    : "SIMULATED MARKET CLOSED"}
                </span>

                <button
                  type="button"
                  disabled={busyKey === "market-status" || loadingOverview}
                  onClick={() =>
                    handleToggleMarket(!(overview?.market.isMarketOpen ?? true))
                  }
                  className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                    overview?.market.isMarketOpen ?? true
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {overview?.market.isMarketOpen ?? true
                    ? "Close Market"
                    : "Open Market"}
                </button>

                <button
                  type="button"
                  disabled={busyKey === "market-tick"}
                  onClick={handleManualTick}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {busyKey === "market-tick"
                    ? "Ticking..."
                    : "Trigger Simulation Tick"}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <div className="text-xs font-medium text-slate-500">
                Registered Users
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {overview?.users.total ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overview?.users.active ?? 0} active ·{" "}
                {overview?.users.admins ?? 0} admin(s)
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <div className="text-xs font-medium text-slate-500">
                Simulated Stocks
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {overview?.stocks.total ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overview?.stocks.active ?? 0} active ·{" "}
                {overview?.stocks.inactive ?? 0} inactive
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <div className="text-xs font-medium text-slate-500">
                Platform Orders
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {overview?.orders.total ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overview?.orders.open ?? 0} open ·{" "}
                {overview?.orders.filled ?? 0} filled
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <div className="text-xs font-medium text-slate-500">
                Executed Trades
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {overview?.trades.total ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {(overview?.trades.totalVolumeShares ?? 0).toLocaleString(
                  "en-PK"
                )}{" "}
                shares traded
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <div className="text-xs font-medium text-slate-500">
                Total Traded Value
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {formatPKR(overview?.trades.totalVolumePkr ?? 0)}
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
                {overview?.transactions.total ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Mode: {overview?.market.mode ?? "SIMULATION"}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STOCKS MANAGEMENT */}
      {activeTab === "stocks" && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateStock}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
          >
            <h2 className="text-sm font-bold text-slate-900">
              Add Simulated PSX Instrument
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <input
                type="text"
                required
                placeholder="Symbol (e.g. MEBL)"
                value={newStock.symbol}
                onChange={(e) =>
                  setNewStock((p) => ({ ...p, symbol: e.target.value }))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                required
                placeholder="Company Name"
                value={newStock.name}
                onChange={(e) =>
                  setNewStock((p) => ({ ...p, name: e.target.value }))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none lg:col-span-2"
              />
              <input
                type="text"
                required
                placeholder="Sector"
                value={newStock.sector}
                onChange={(e) =>
                  setNewStock((p) => ({ ...p, sector: e.target.value }))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
              />
              <input
                type="number"
                required
                min={0.01}
                step={0.01}
                placeholder="Price (PKR)"
                value={newStock.currentPrice}
                onChange={(e) =>
                  setNewStock((p) => ({ ...p, currentPrice: e.target.value }))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyKey === "create-stock"}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busyKey === "create-stock" ? "Adding..." : "Add Stock"}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                Stock Instruments ({stocksData?.stocks.length ?? 0})
              </h2>
              <input
                type="text"
                placeholder="Search symbol, company, sector..."
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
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
                  {(stocksData?.stocks ?? []).map((s) => (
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
                            type="number"
                            min={0.01}
                            step={0.01}
                            value={stockEditPrices[s.id] ?? s.price.toFixed(2)}
                            onChange={(e) =>
                              setStockEditPrices((p) => ({
                                ...p,
                                [s.id]: e.target.value,
                              }))
                            }
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyKey === `stock-${s.id}`}
                            onClick={() => {
                              const nextVal = Number(stockEditPrices[s.id]);
                              if (Number.isFinite(nextVal) && nextVal > 0) {
                                void handleUpdateStock(s, {
                                  currentPrice: nextVal,
                                });
                              }
                            }}
                            className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            Set
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busyKey === `stock-${s.id}`}
                          onClick={() =>
                            handleUpdateStock(s, { isActive: !s.isActive })
                          }
                          className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                            s.isActive
                              ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {s.isActive ? "Disable" : "Enable"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* USERS MANAGEMENT */}
      {activeTab === "users" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Platform Users ({usersData?.pagination.total ?? 0})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Search name or email..."
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUsersPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-56"
              />
              <select
                value={userRoleFilter}
                onChange={(e) => {
                  setUserRoleFilter(e.target.value as "" | UserRole);
                  setUsersPage(1);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">All Roles</option>
                <option value="TRADER">TRADER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-[820px] divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Virtual Balance</th>
                  <th className="px-3 py-2.5 text-right">Orders / Trades</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(usersData?.users ?? []).map((u) => {
                  const isSelf = u.id === user.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {u.fullName} {isSelf ? "(You)" : ""}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u.email}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            u.role === "ADMIN"
                              ? "bg-purple-50 text-purple-700"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            u.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {u.isActive ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatPKR(u.balance)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                        {u.ordersCount} / {u.tradesCount}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSelf || busyKey === `user-${u.id}`}
                            onClick={() =>
                              handleUpdateUser(u, {
                                role: u.role === "ADMIN" ? "TRADER" : "ADMIN",
                              })
                            }
                            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >
                            {u.role === "ADMIN" ? "Make Trader" : "Make Admin"}
                          </button>
                          <button
                            type="button"
                            disabled={isSelf || busyKey === `user-${u.id}`}
                            onClick={() =>
                              handleUpdateUser(u, { isActive: !u.isActive })
                            }
                            className={`rounded border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                              u.isActive
                                ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                          >
                            {u.isActive ? "Suspend" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {usersData && usersData.pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {usersData.pagination.page} of{" "}
                {usersData.pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={usersPage <= 1}
                  onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={usersPage >= usersData.pagination.totalPages}
                  onClick={() => setUsersPage((p) => p + 1)}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ORDERS & TRADES */}
      {activeTab === "orders" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(["orders", "trades"] as const).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => {
                    setActivitySubTab(sub);
                    setActivityPage(1);
                  }}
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
                placeholder="Search user or symbol..."
                value={activitySearch}
                onChange={(e) => {
                  setActivitySearch(e.target.value);
                  setActivityPage(1);
                }}
                className="w-52 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
              {activitySubTab === "orders" && (
                <select
                  value={orderStatusFilter}
                  onChange={(e) => {
                    setOrderStatusFilter(e.target.value as "" | OrderStatus);
                    setActivityPage(1);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="OPEN">OPEN</option>
                  <option value="PENDING">PENDING</option>
                  <option value="FILLED">FILLED</option>
                  <option value="CANCELLED">CANCELLED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              )}
            </div>
          </div>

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
                          {o.averageFillPrice
                            ? formatPKR(o.averageFillPrice)
                            : o.limitPrice
                            ? formatPKR(o.limitPrice)
                            : formatPKR(o.currentMarketPrice)}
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
                              disabled={busyKey === `cancel-${o.id}`}
                              onClick={() => handleAdminCancelOrder(o.id)}
                              className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Cancel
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
                        {new Date(t.executedAt).toLocaleString("en-PK", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {((activitySubTab === "orders" &&
            ordersData &&
            ordersData.pagination.totalPages > 1) ||
            (activitySubTab === "trades" &&
              tradesData &&
              tradesData.pagination.totalPages > 1)) && (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {activityPage} of{" "}
                {activitySubTab === "orders"
                  ? ordersData?.pagination.totalPages
                  : tradesData?.pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={activityPage <= 1}
                  onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={
                    activityPage >=
                    ((activitySubTab === "orders"
                      ? ordersData?.pagination.totalPages
                      : tradesData?.pagination.totalPages) ?? 1)
                  }
                  onClick={() => setActivityPage((p) => p + 1)}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TRANSACTIONS AUDIT */}
      {activeTab === "transactions" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Virtual Ledger Audit ({txData?.pagination.total ?? 0})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Search user or description..."
                value={txSearch}
                onChange={(e) => {
                  setTxSearch(e.target.value);
                  setTxPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-56"
              />
              <select
                value={txTypeFilter}
                onChange={(e) => {
                  setTxTypeFilter(e.target.value as "" | TransactionType);
                  setTxPage(1);
                }}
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
                      {new Date(tx.createdAt).toLocaleString("en-PK", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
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
                  disabled={txPage <= 1}
                  onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={txPage >= txData.pagination.totalPages}
                  onClick={() => setTxPage((p) => p + 1)}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
