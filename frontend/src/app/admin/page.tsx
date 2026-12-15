"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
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

type MessageSection =
  | "overview"
  | "market"
  | "stocks"
  | "users"
  | "activity"
  | "transactions";

interface SectionMessage {
  error: string | null;
  success: string | null;
}

type MessagesState = Record<MessageSection, SectionMessage>;

function createEmptyMessages(): MessagesState {
  return {
    overview: { error: null, success: null },
    market: { error: null, success: null },
    stocks: { error: null, success: null },
    users: { error: null, success: null },
    activity: { error: null, success: null },
    transactions: { error: null, success: null },
  };
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function SectionBanner({
  error,
  success,
  loadingLabel,
  onRetry,
}: {
  error: string | null;
  success: string | null;
  loadingLabel?: string | null;
  onRetry?: () => void;
}) {
  if (!error && !success && !loadingLabel) return null;

  return (
    <div className="space-y-2">
      {loadingLabel && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-600"
        >
          <span
            aria-hidden="true"
            className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700"
          />
          {loadingLabel}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={Boolean(loadingLabel)}
              className="rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              Retry
            </button>
          )}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          {success}
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  const { user, token, isLoading: authLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const sessionKey = token && user?.id ? `${user.id}:${token}` : null;

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [messages, setMessages] = useState<MessagesState>(createEmptyMessages);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const sessionKeyRef = useRef<string | null>(null);
  const sessionEpochRef = useRef(0);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const requestIds = useRef({
    overview: 0,
    stocks: 0,
    users: 0,
    activity: 0,
    transactions: 0,
  });

  // Overview
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(false);

  // Stocks
  const [stocksData, setStocksData] = useState<AdminStocksResponse | null>(null);
  const [loadingStocks, setLoadingStocks] = useState<boolean>(false);
  const [stockSearch, setStockSearch] = useState<string>("");
  const [debouncedStockSearch, setDebouncedStockSearch] =
    useState<string>("");
  const [stockEditPrices, setStockEditPrices] = useState<Record<string, string>>(
    {}
  );
  const [stockDirtyIds, setStockDirtyIds] = useState<Record<string, boolean>>({});
  const stockDirtyRef = useRef<Record<string, boolean>>({});
  const [newStock, setNewStock] = useState({
    symbol: "",
    name: "",
    sector: "Oil & Gas Exploration",
    currentPrice: "",
    previousClose: "",
  });

  // Users
  const [usersData, setUsersData] = useState<AdminUsersResponse | null>(null);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(false);
  const [userSearch, setUserSearch] = useState<string>("");
  const [debouncedUserSearch, setDebouncedUserSearch] = useState<string>("");
  const [userRoleFilter, setUserRoleFilter] = useState<"" | UserRole>("");
  const [usersPage, setUsersPage] = useState<number>(1);

  // Orders & Trades
  const [activitySubTab, setActivitySubTab] = useState<"orders" | "trades">(
    "orders"
  );
  const [ordersData, setOrdersData] = useState<AdminOrdersResponse | null>(null);
  const [tradesData, setTradesData] = useState<AdminTradesResponse | null>(null);
  const [loadingActivity, setLoadingActivity] = useState<boolean>(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<"" | OrderStatus>(
    ""
  );
  const [activitySearch, setActivitySearch] = useState<string>("");
  const [debouncedActivitySearch, setDebouncedActivitySearch] =
    useState<string>("");
  const [activityPage, setActivityPage] = useState<number>(1);

  // Transactions
  const [txData, setTxData] = useState<AdminTransactionsResponse | null>(null);
  const [loadingTransactions, setLoadingTransactions] = useState<boolean>(false);
  const [txTypeFilter, setTxTypeFilter] = useState<"" | TransactionType>("");
  const [txSearch, setTxSearch] = useState<string>("");
  const [debouncedTxSearch, setDebouncedTxSearch] = useState<string>("");
  const [txPage, setTxPage] = useState<number>(1);

  const setSectionError = useCallback(
    (section: MessageSection, message: string) => {
      setMessages((prev) => ({
        ...prev,
        [section]: { error: message, success: null },
      }));
    },
    []
  );

  const setSectionSuccess = useCallback(
    (section: MessageSection, message: string) => {
      setMessages((prev) => ({
        ...prev,
        [section]: { error: null, success: message },
      }));
    },
    []
  );

  const clearSectionError = useCallback((section: MessageSection) => {
    setMessages((prev) =>
      prev[section].error === null
        ? prev
        : { ...prev, [section]: { ...prev[section], error: null } }
    );
  }, []);

  const clearSectionMessages = useCallback((section: MessageSection) => {
    setMessages((prev) =>
      prev[section].error === null && prev[section].success === null
        ? prev
        : { ...prev, [section]: { error: null, success: null } }
    );
  }, []);

  const markStockDirty = useCallback((id: string, dirty: boolean) => {
    const next = { ...stockDirtyRef.current };
    if (dirty) {
      next[id] = true;
    } else {
      delete next[id];
    }
    stockDirtyRef.current = next;
    setStockDirtyIds(next);
  }, []);

  const beginBusy = (key: string): boolean => {
    if (busyRef.current) return false;
    busyRef.current = key;
    setBusyKey(key);
    return true;
  };

  const endBusy = (key: string): void => {
    if (busyRef.current === key) {
      busyRef.current = null;
      setBusyKey(null);
    }
  };

  const loadOverview = useCallback(async () => {
    if (!token || !isAdmin || !sessionKey) return;
    const activeSession = sessionKey;
    const requestId = ++requestIds.current.overview;
    setLoadingOverview(true);
    clearSectionError("overview");
    try {
      const data = await apiFetch<AdminOverviewResponse>(
        "/api/admin/overview",
        { token }
      );
      if (
        requestId !== requestIds.current.overview ||
        sessionKeyRef.current !== activeSession
      ) {
        return;
      }
      setOverview(data);
    } catch (err) {
      if (
        requestId !== requestIds.current.overview ||
        sessionKeyRef.current !== activeSession
      ) {
        return;
      }
      setSectionError(
        "overview",
        getErrorMessage(err, "Failed to load admin overview.")
      );
    } finally {
      if (
        requestId === requestIds.current.overview &&
        sessionKeyRef.current === activeSession
      ) {
        setLoadingOverview(false);
      }
    }
  }, [clearSectionError, isAdmin, sessionKey, setSectionError, token]);

  const loadStocks = useCallback(
    async (search: string) => {
      if (!token || !isAdmin || !sessionKey) return;
      const activeSession = sessionKey;
      const requestId = ++requestIds.current.stocks;
      setLoadingStocks(true);
      clearSectionError("stocks");
      const params = new URLSearchParams();
      const trimmedSearch = search.trim();
      if (trimmedSearch) params.set("search", trimmedSearch);
      try {
        const data = await apiFetch<AdminStocksResponse>(
          `/api/admin/stocks${params.toString() ? `?${params}` : ""}`,
          { token }
        );
        if (
          requestId !== requestIds.current.stocks ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setStocksData(data);
        setStockEditPrices((prev) => {
          const next: Record<string, string> = {};
          for (const s of data.stocks) {
            next[s.id] = stockDirtyRef.current[s.id]
              ? (prev[s.id] ?? s.price.toFixed(2))
              : s.price.toFixed(2);
          }
          for (const [id, value] of Object.entries(prev)) {
            if (stockDirtyRef.current[id] && !(id in next)) {
              next[id] = value;
            }
          }
          return next;
        });
      } catch (err) {
        if (
          requestId !== requestIds.current.stocks ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setSectionError(
          "stocks",
          getErrorMessage(err, "Failed to load admin stocks.")
        );
      } finally {
        if (
          requestId === requestIds.current.stocks &&
          sessionKeyRef.current === activeSession
        ) {
          setLoadingStocks(false);
        }
      }
    },
    [clearSectionError, isAdmin, sessionKey, setSectionError, token]
  );

  const loadUsers = useCallback(
    async (page: number, search: string, role: "" | UserRole) => {
      if (!token || !isAdmin || !sessionKey) return;
      const activeSession = sessionKey;
      const requestId = ++requestIds.current.users;
      setLoadingUsers(true);
      clearSectionError("users");
      const params = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      const trimmedSearch = search.trim();
      if (trimmedSearch) params.set("search", trimmedSearch);
      if (role) params.set("role", role);
      try {
        const data = await apiFetch<AdminUsersResponse>(
          `/api/admin/users?${params.toString()}`,
          { token }
        );
        if (
          requestId !== requestIds.current.users ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setUsersData(data);
      } catch (err) {
        if (
          requestId !== requestIds.current.users ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setSectionError("users", getErrorMessage(err, "Failed to load users."));
      } finally {
        if (
          requestId === requestIds.current.users &&
          sessionKeyRef.current === activeSession
        ) {
          setLoadingUsers(false);
        }
      }
    },
    [clearSectionError, isAdmin, sessionKey, setSectionError, token]
  );

  const loadActivity = useCallback(
    async (
      subTab: "orders" | "trades",
      page: number,
      search: string,
      status: "" | OrderStatus
    ) => {
      if (!token || !isAdmin || !sessionKey) return;
      const activeSession = sessionKey;
      const requestId = ++requestIds.current.activity;
      setLoadingActivity(true);
      clearSectionError("activity");
      const params = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      const trimmedSearch = search.trim();
      if (trimmedSearch) params.set("search", trimmedSearch);

      try {
        if (subTab === "orders") {
          if (status) params.set("status", status);
          const data = await apiFetch<AdminOrdersResponse>(
            `/api/admin/orders?${params.toString()}`,
            { token }
          );
          if (
            requestId !== requestIds.current.activity ||
            sessionKeyRef.current !== activeSession
          ) {
            return;
          }
          setOrdersData(data);
        } else {
          const data = await apiFetch<AdminTradesResponse>(
            `/api/admin/trades?${params.toString()}`,
            { token }
          );
          if (
            requestId !== requestIds.current.activity ||
            sessionKeyRef.current !== activeSession
          ) {
            return;
          }
          setTradesData(data);
        }
      } catch (err) {
        if (
          requestId !== requestIds.current.activity ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setSectionError(
          "activity",
          getErrorMessage(err, "Failed to load orders/trades.")
        );
      } finally {
        if (
          requestId === requestIds.current.activity &&
          sessionKeyRef.current === activeSession
        ) {
          setLoadingActivity(false);
        }
      }
    },
    [clearSectionError, isAdmin, sessionKey, setSectionError, token]
  );

  const loadTransactions = useCallback(
    async (page: number, type: "" | TransactionType, search: string) => {
      if (!token || !isAdmin || !sessionKey) return;
      const activeSession = sessionKey;
      const requestId = ++requestIds.current.transactions;
      setLoadingTransactions(true);
      clearSectionError("transactions");
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });
      if (type) params.set("type", type);
      const trimmedSearch = search.trim();
      if (trimmedSearch) params.set("search", trimmedSearch);
      try {
        const data = await apiFetch<AdminTransactionsResponse>(
          `/api/admin/transactions?${params.toString()}`,
          { token }
        );
        if (
          requestId !== requestIds.current.transactions ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setTxData(data);
      } catch (err) {
        if (
          requestId !== requestIds.current.transactions ||
          sessionKeyRef.current !== activeSession
        ) {
          return;
        }
        setSectionError(
          "transactions",
          getErrorMessage(err, "Failed to load transactions.")
        );
      } finally {
        if (
          requestId === requestIds.current.transactions &&
          sessionKeyRef.current === activeSession
        ) {
          setLoadingTransactions(false);
        }
      }
    },
    [clearSectionError, isAdmin, sessionKey, setSectionError, token]
  );

  // Reset all admin data and invalidate in-flight requests whenever the
  // authenticated session changes (logout, token refresh, or user switch).
  useEffect(() => {
    sessionKeyRef.current = sessionKey;
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);

    requestIds.current.overview += 1;
    requestIds.current.stocks += 1;
    requestIds.current.users += 1;
    requestIds.current.activity += 1;
    requestIds.current.transactions += 1;

    busyRef.current = null;
    setBusyKey(null);
    setMessages(createEmptyMessages());
    setActiveTab("overview");

    setOverview(null);
    setLoadingOverview(false);

    setStocksData(null);
    setLoadingStocks(false);
    setStockSearch("");
    setDebouncedStockSearch("");
    setStockEditPrices({});
    stockDirtyRef.current = {};
    setStockDirtyIds({});
    setNewStock({
      symbol: "",
      name: "",
      sector: "Oil & Gas Exploration",
      currentPrice: "",
      previousClose: "",
    });

    setUsersData(null);
    setLoadingUsers(false);
    setUserSearch("");
    setDebouncedUserSearch("");
    setUserRoleFilter("");
    setUsersPage(1);

    setOrdersData(null);
    setTradesData(null);
    setLoadingActivity(false);
    setOrderStatusFilter("");
    setActivitySearch("");
    setDebouncedActivitySearch("");
    setActivityPage(1);
    setActivitySubTab("orders");

    setTxData(null);
    setLoadingTransactions(false);
    setTxTypeFilter("");
    setTxSearch("");
    setDebouncedTxSearch("");
    setTxPage(1);
  }, [sessionKey]);

  // Debounce search inputs so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedStockSearch(stockSearch.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [stockSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedUserSearch(userSearch.trim());
      setUsersPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [userSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedActivitySearch(activitySearch.trim());
      setActivityPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [activitySearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedTxSearch(txSearch.trim());
      setTxPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [txSearch]);

  useEffect(() => {
    if (!token || !isAdmin || !sessionKey) return;
    if (sessionEpoch !== sessionEpochRef.current) return;
    if (activeTab !== "overview") return;
    const timer = window.setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeTab, isAdmin, loadOverview, sessionEpoch, sessionKey, token]);

  useEffect(() => {
    if (!token || !isAdmin || !sessionKey) return;
    if (sessionEpoch !== sessionEpochRef.current) return;
    if (activeTab !== "stocks") return;
    const timer = window.setTimeout(() => {
      void loadStocks(debouncedStockSearch);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    debouncedStockSearch,
    isAdmin,
    loadStocks,
    sessionEpoch,
    sessionKey,
    token,
  ]);

  useEffect(() => {
    if (!token || !isAdmin || !sessionKey) return;
    if (sessionEpoch !== sessionEpochRef.current) return;
    if (activeTab !== "users") return;
    const timer = window.setTimeout(() => {
      void loadUsers(usersPage, debouncedUserSearch, userRoleFilter);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    debouncedUserSearch,
    isAdmin,
    loadUsers,
    sessionEpoch,
    sessionKey,
    token,
    userRoleFilter,
    usersPage,
  ]);

  useEffect(() => {
    if (!token || !isAdmin || !sessionKey) return;
    if (sessionEpoch !== sessionEpochRef.current) return;
    if (activeTab !== "orders") return;
    const timer = window.setTimeout(() => {
      void loadActivity(
        activitySubTab,
        activityPage,
        debouncedActivitySearch,
        orderStatusFilter
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    activityPage,
    activitySubTab,
    debouncedActivitySearch,
    isAdmin,
    loadActivity,
    orderStatusFilter,
    sessionEpoch,
    sessionKey,
    token,
  ]);

  useEffect(() => {
    if (!token || !isAdmin || !sessionKey) return;
    if (sessionEpoch !== sessionEpochRef.current) return;
    if (activeTab !== "transactions") return;
    const timer = window.setTimeout(() => {
      void loadTransactions(txPage, txTypeFilter, debouncedTxSearch);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    debouncedTxSearch,
    isAdmin,
    loadTransactions,
    sessionEpoch,
    sessionKey,
    token,
    txPage,
    txTypeFilter,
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
    if (!token || !sessionKey) return;
    if (!beginBusy("market-status")) return;
    const activeSession = sessionKey;
    clearSectionMessages("market");
    try {
      await apiFetch("/api/admin/market-status", {
        method: "PATCH",
        token,
        body: JSON.stringify({ isMarketOpen }),
      });
      if (sessionKeyRef.current !== activeSession) return;
      setSectionSuccess(
        "market",
        isMarketOpen
          ? "Simulated PSX market is now OPEN."
          : "Simulated PSX market is now CLOSED (new orders & ticks paused)."
      );
      await loadOverview();
    } catch (err) {
      if (sessionKeyRef.current !== activeSession) return;
      setSectionError(
        "market",
        getErrorMessage(err, "Failed to update market status.")
      );
    } finally {
      endBusy("market-status");
    }
  };

  const handleManualTick = async () => {
    if (!token || !sessionKey) return;
    if (!beginBusy("market-tick")) return;
    const activeSession = sessionKey;
    clearSectionMessages("market");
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
      if (sessionKeyRef.current !== activeSession) return;
      if (res.skipped) {
        setSectionSuccess(
          "market",
          `Tick skipped: ${res.reason ?? "MARKET_CLOSED"}`
        );
      } else {
        setSectionSuccess(
          "market",
          `Simulated tick complete: ${res.updatedCount} stocks updated, ${res.matchedOrdersCount} limit orders matched.`
        );
      }
      await loadOverview();
    } catch (err) {
      if (sessionKeyRef.current !== activeSession) return;
      setSectionError(
        "market",
        getErrorMessage(err, "Failed to run market tick.")
      );
    } finally {
      endBusy("market-tick");
    }
  };

  const handleCreateStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !sessionKey) return;
    const symbol = newStock.symbol.trim().toUpperCase();
    const name = newStock.name.trim();
    const sector = newStock.sector.trim();
    const currentPrice = Number(newStock.currentPrice);
    const previousCloseRaw = newStock.previousClose.trim();
    const previousClose =
      previousCloseRaw === "" ? undefined : Number(previousCloseRaw);

    if (!symbol || !name || !sector) {
      setSectionError("stocks", "Symbol, company name, and sector are required.");
      return;
    }
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
      setSectionError("stocks", "Current price must be a positive number.");
      return;
    }
    if (
      previousClose !== undefined &&
      (!Number.isFinite(previousClose) || previousClose <= 0)
    ) {
      setSectionError("stocks", "Previous close must be a positive number.");
      return;
    }
    if (!beginBusy("create-stock")) return;
    const activeSession = sessionKey;
    clearSectionMessages("stocks");
    try {
      await apiFetch("/api/admin/stocks", {
        method: "POST",
        token,
        body: JSON.stringify({
          symbol,
          name,
          sector,
          currentPrice,
          ...(previousClose !== undefined ? { previousClose } : {}),
        }),
      });
      if (sessionKeyRef.current !== activeSession) return;
      setSectionSuccess(
        "stocks",
        `Added simulated stock ${symbol} and invalidated Redis market cache.`
      );
      setNewStock({
        symbol: "",
        name: "",
        sector: newStock.sector,
        currentPrice: "",
        previousClose: "",
      });
      await loadStocks(debouncedStockSearch);
    } catch (err) {
      if (sessionKeyRef.current !== activeSession) return;
      setSectionError(
        "stocks",
        getErrorMessage(err, "Failed to create stock.")
      );
    } finally {
      endBusy("create-stock");
    }
  };

  const handleUpdateStock = async (
    stock: MarketQuote,
    patch: { currentPrice?: number; isActive?: boolean }
  ) => {
    if (!token || !sessionKey) return;
    const busy = `stock-${stock.id}`;
    if (!beginBusy(busy)) return;
    const activeSession = sessionKey;
    clearSectionMessages("stocks");
    try {
      const res = await apiFetch<{
        stock: MarketQuote;
        matchedOrdersCount: number;
      }>(`/api/admin/stocks/${stock.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(patch),
      });
      if (sessionKeyRef.current !== activeSession) return;
      setSectionSuccess(
        "stocks",
        `Updated ${res.stock.symbol}${
          res.matchedOrdersCount > 0
            ? ` (${res.matchedOrdersCount} resting LIMIT order(s) matched)`
            : ""
        }.`
      );
      if (patch.currentPrice !== undefined) {
        markStockDirty(stock.id, false);
        setStockEditPrices((prev) => ({
          ...prev,
          [stock.id]: res.stock.price.toFixed(2),
        }));
      }
      await loadStocks(debouncedStockSearch);
    } catch (err) {
      if (sessionKeyRef.current !== activeSession) return;
      setSectionError(
        "stocks",
        getErrorMessage(err, "Failed to update stock.")
      );
    } finally {
      endBusy(busy);
    }
  };

  const handleCancelStockEdit = (stock: MarketQuote) => {
    markStockDirty(stock.id, false);
    setStockEditPrices((prev) => ({
      ...prev,
      [stock.id]: stock.price.toFixed(2),
    }));
  };

  const handleUpdateUser = async (
    target: AdminUserItem,
    patch: { isActive?: boolean; role?: UserRole }
  ) => {
    if (!token || !sessionKey) return;
    const busy = `user-${target.id}`;
    if (!beginBusy(busy)) return;
    const activeSession = sessionKey;
    clearSectionMessages("users");
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(patch),
      });
      if (sessionKeyRef.current !== activeSession) return;
      setSectionSuccess("users", `Updated user ${target.email}.`);
      await loadUsers(usersPage, debouncedUserSearch, userRoleFilter);
    } catch (err) {
      if (sessionKeyRef.current !== activeSession) return;
      setSectionError(
        "users",
        getErrorMessage(err, "Failed to update user.")
      );
    } finally {
      endBusy(busy);
    }
  };

  const handleAdminCancelOrder = async (orderId: string) => {
    if (!token || !sessionKey) return;
    const busy = `cancel-${orderId}`;
    if (!beginBusy(busy)) return;
    const activeSession = sessionKey;
    clearSectionMessages("activity");
    try {
      await apiFetch(`/api/admin/orders/${orderId}/cancel`, {
        method: "POST",
        token,
      });
      if (sessionKeyRef.current !== activeSession) return;
      setSectionSuccess(
        "activity",
        `Cancelled order ${orderId} and released reserved funds/shares.`
      );
      await loadActivity(
        activitySubTab,
        activityPage,
        debouncedActivitySearch,
        orderStatusFilter
      );
    } catch (err) {
      if (sessionKeyRef.current !== activeSession) return;
      setSectionError(
        "activity",
        getErrorMessage(err, "Failed to cancel order.")
      );
    } finally {
      endBusy(busy);
    }
  };

  const marketOpen = overview ? overview.market.isMarketOpen : null;
  const isBusy = busyKey !== null;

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

        <div
          role="tablist"
          aria-label="Admin sections"
          className="no-scrollbar -mx-3 flex w-full items-center gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0"
        >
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
              id={`admin-tab-${tabKey}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tabKey}
              aria-controls={`admin-panel-${tabKey}`}
              onClick={() => setActiveTab(tabKey)}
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

      {/* OVERVIEW & MARKET CONTROLS */}
      {activeTab === "overview" && (
        <div
          role="tabpanel"
          id="admin-panel-overview"
          aria-labelledby="admin-tab-overview"
          className="space-y-6"
        >
          <SectionBanner
            error={messages.overview.error}
            success={messages.overview.success}
            loadingLabel={
              loadingOverview
                ? overview
                  ? "Refreshing overview..."
                  : "Loading overview..."
                : null
            }
            onRetry={() => void loadOverview()}
          />
          <SectionBanner
            error={messages.market.error}
            success={messages.market.success}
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
                      void handleToggleMarket(!marketOpen);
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
                  onClick={() => void handleManualTick()}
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
                {overview
                  ? formatPKR(overview.trades.totalVolumePkr)
                  : "—"}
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
      )}

      {/* STOCKS MANAGEMENT */}
      {activeTab === "stocks" && (
        <div
          role="tabpanel"
          id="admin-panel-stocks"
          aria-labelledby="admin-tab-stocks"
          className="space-y-6"
        >
          <SectionBanner
            error={messages.stocks.error}
            success={messages.stocks.success}
            loadingLabel={
              loadingStocks
                ? stocksData
                  ? "Refreshing stocks..."
                  : "Loading stocks..."
                : null
            }
            onRetry={() => void loadStocks(debouncedStockSearch)}
          />

          <form
            onSubmit={handleCreateStock}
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
                    setNewStock((p) => ({ ...p, symbol: e.target.value }))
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
                    setNewStock((p) => ({ ...p, name: e.target.value }))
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
                    setNewStock((p) => ({ ...p, sector: e.target.value }))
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
                    setNewStock((p) => ({ ...p, currentPrice: e.target.value }))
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
                    setNewStock((p) => ({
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
                Stock Instruments (
                {stocksData ? stocksData.stocks.length : "—"})
              </h2>
              <input
                type="text"
                aria-label="Search stocks by symbol, company, or sector"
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
                  {(stocksData?.stocks ?? []).map((s) => {
                    const priceValue =
                      stockEditPrices[s.id] ?? s.price.toFixed(2);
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
                        <td className="px-3 py-2.5 text-slate-500">
                          {s.sector}
                        </td>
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
                              onChange={(e) => {
                                const value = e.target.value;
                                setStockEditPrices((p) => ({
                                  ...p,
                                  [s.id]: value,
                                }));
                                markStockDirty(s.id, true);
                              }}
                              className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs disabled:opacity-60"
                            />
                            <button
                              type="button"
                              disabled={isBusy || !isDirty || !isPriceValid}
                              aria-label={`Save price for ${s.symbol}`}
                              onClick={() => {
                                if (isPriceValid) {
                                  void handleUpdateStock(s, {
                                    currentPrice: numericPrice,
                                  });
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
                                onClick={() => handleCancelStockEdit(s)}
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
                              void handleUpdateStock(s, {
                                isActive: !s.isActive,
                              })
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
      )}

      {/* USERS MANAGEMENT */}
      {activeTab === "users" && (
        <div
          role="tabpanel"
          id="admin-panel-users"
          aria-labelledby="admin-tab-users"
          className="space-y-4"
        >
          <SectionBanner
            error={messages.users.error}
            success={messages.users.success}
            loadingLabel={
              loadingUsers
                ? usersData
                  ? "Refreshing users..."
                  : "Loading users..."
                : null
            }
            onRetry={() =>
              void loadUsers(usersPage, debouncedUserSearch, userRoleFilter)
            }
          />
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                Platform Users (
                {usersData ? usersData.pagination.total : "—"})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  aria-label="Search users by name or email"
                  placeholder="Search name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-56"
                />
                <select
                  aria-label="Filter users by role"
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
                    const rowBusy = busyKey === `user-${u.id}`;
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
                              disabled={isSelf || isBusy}
                              onClick={() =>
                                void handleUpdateUser(u, {
                                  role: u.role === "ADMIN" ? "TRADER" : "ADMIN",
                                })
                              }
                              className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              {rowBusy
                                ? "Updating..."
                                : u.role === "ADMIN"
                                  ? "Make Trader"
                                  : "Make Admin"}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || isBusy}
                              onClick={() =>
                                void handleUpdateUser(u, {
                                  isActive: !u.isActive,
                                })
                              }
                              className={`rounded border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                                u.isActive
                                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                            >
                              {rowBusy
                                ? "Updating..."
                                : u.isActive
                                  ? "Suspend"
                                  : "Activate"}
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
                    disabled={usersPage <= 1 || loadingUsers}
                    onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={
                      usersPage >= usersData.pagination.totalPages ||
                      loadingUsers
                    }
                    onClick={() => setUsersPage((p) => p + 1)}
                    className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDERS & TRADES */}
      {activeTab === "orders" && (
        <div
          role="tabpanel"
          id="admin-panel-orders"
          aria-labelledby="admin-tab-orders"
          className="space-y-4"
        >
          <SectionBanner
            error={messages.activity.error}
            success={messages.activity.success}
            loadingLabel={
              loadingActivity
                ? (activitySubTab === "orders" ? ordersData : tradesData)
                  ? "Refreshing activity..."
                  : "Loading activity..."
                : null
            }
            onRetry={() =>
              void loadActivity(
                activitySubTab,
                activityPage,
                debouncedActivitySearch,
                orderStatusFilter
              )
            }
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
                    onClick={() => {
                      setActivitySubTab(sub);
                      setActivityPage(1);
                      clearSectionMessages("activity");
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
                  aria-label="Search orders or trades by user or symbol"
                  placeholder="Search user or symbol..."
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  className="w-52 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                />
                {activitySubTab === "orders" && (
                  <select
                    aria-label="Filter orders by status"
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
                              disabled={isBusy}
                              aria-label={`Cancel order ${o.id} for ${o.symbol}`}
                              onClick={() =>
                                void handleAdminCancelOrder(o.id)
                              }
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
                  disabled={activityPage <= 1 || loadingActivity}
                  onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={
                    loadingActivity ||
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
          </div>
        </div>
      )}

      {/* TRANSACTIONS AUDIT */}
      {activeTab === "transactions" && (
        <div
          role="tabpanel"
          id="admin-panel-transactions"
          aria-labelledby="admin-tab-transactions"
          className="space-y-4"
        >
          <SectionBanner
            error={messages.transactions.error}
            success={messages.transactions.success}
            loadingLabel={
              loadingTransactions
                ? txData
                  ? "Refreshing transactions..."
                  : "Loading transactions..."
                : null
            }
            onRetry={() =>
              void loadTransactions(txPage, txTypeFilter, debouncedTxSearch)
            }
          />
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                Virtual Ledger Audit (
                {txData ? txData.pagination.total : "—"})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  aria-label="Search transactions by user or description"
                  placeholder="Search user or description..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-56"
                />
                <select
                  aria-label="Filter transactions by type"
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
                  Page {txData.pagination.page} of{" "}
                  {txData.pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={txPage <= 1 || loadingTransactions}
                    onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={
                      txPage >= txData.pagination.totalPages ||
                      loadingTransactions
                    }
                    onClick={() => setTxPage((p) => p + 1)}
                    className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
