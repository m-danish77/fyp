"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminActivityTab } from "@/components/admin/AdminActivityTab";
import { AdminOverviewTab } from "@/components/admin/AdminOverviewTab";
import {
  AdminStocksTab,
  type NewStockFormState,
} from "@/components/admin/AdminStocksTab";
import { AdminTransactionsTab } from "@/components/admin/AdminTransactionsTab";
import { AdminUsersTab } from "@/components/admin/AdminUsersTab";
import type { SectionMessage } from "@/components/admin/SectionBanner";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import type {
  AdminOrdersResponse,
  AdminOverviewResponse,
  AdminStocksResponse,
  AdminTradesResponse,
  AdminTransactionsResponse,
  AdminUserItem,
  AdminUsersResponse,
} from "@/types/admin";
import type { UserRole } from "@/types/auth";
import type { MarketQuote } from "@/types/market";
import type { OrderStatus } from "@/types/order";
import type { TransactionType } from "@/types/wallet";

type AdminTab = "overview" | "stocks" | "users" | "orders" | "transactions";

type MessageSection =
  | "overview"
  | "market"
  | "stocks"
  | "users"
  | "activity"
  | "transactions";

type MessagesState = Record<MessageSection, SectionMessage>;

const ADMIN_TABS: ReadonlyArray<readonly [AdminTab, string]> = [
  ["overview", "Overview & Market"],
  ["stocks", "Stocks"],
  ["users", "Users"],
  ["orders", "Orders & Trades"],
  ["transactions", "Transactions"],
];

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

export default function AdminPage() {
  const { user, token, isLoading: authLoading } = useAuth();

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-500">
        Verifying administrator session...
      </div>
    );
  }

  if (!user || !token) {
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

  if (user.role !== "ADMIN") {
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

  // Keying by session remounts cleanly on user/token change so all admin state
  // and in-flight requests reset without manual state clearing.
  return <AdminContent key={`${user.id}:${token}`} userId={user.id} token={token} />;
}

function AdminContent({ userId, token }: { userId: string; token: string }) {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [messages, setMessages] = useState<MessagesState>(createEmptyMessages);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const requestIds = useRef({
    overview: 0,
    stocks: 0,
    users: 0,
    activity: 0,
    transactions: 0,
  });

  useEffect(() => {
    mountedRef.current = true;
    const ids = requestIds.current;
    return () => {
      mountedRef.current = false;
      ids.overview += 1;
      ids.stocks += 1;
      ids.users += 1;
      ids.activity += 1;
      ids.transactions += 1;
    };
  }, []);

  // Overview
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(false);

  // Stocks
  const [stocksData, setStocksData] = useState<AdminStocksResponse | null>(null);
  const [loadingStocks, setLoadingStocks] = useState<boolean>(false);
  const [stockSearch, setStockSearch] = useState<string>("");
  const [debouncedStockSearch, setDebouncedStockSearch] = useState<string>("");
  const [stockEditPrices, setStockEditPrices] = useState<Record<string, string>>({});
  const [stockDirtyIds, setStockDirtyIds] = useState<Record<string, boolean>>({});
  const stockDirtyRef = useRef<Record<string, boolean>>({});
  const [newStock, setNewStock] = useState<NewStockFormState>({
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
  const [orderStatusFilter, setOrderStatusFilter] = useState<"" | OrderStatus>("");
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
      if (mountedRef.current) {
        setBusyKey(null);
      }
    }
  };

  const loadOverview = useCallback(async () => {
    const requestId = ++requestIds.current.overview;
    setLoadingOverview(true);
    clearSectionError("overview");
    try {
      const data = await apiFetch<AdminOverviewResponse>(
        "/api/admin/overview",
        { token }
      );
      if (!mountedRef.current || requestId !== requestIds.current.overview) {
        return;
      }
      setOverview(data);
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIds.current.overview) {
        return;
      }
      setSectionError(
        "overview",
        getErrorMessage(err, "Failed to load admin overview.")
      );
    } finally {
      if (mountedRef.current && requestId === requestIds.current.overview) {
        setLoadingOverview(false);
      }
    }
  }, [clearSectionError, setSectionError, token]);

  const loadStocks = useCallback(
    async (search: string) => {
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
        if (!mountedRef.current || requestId !== requestIds.current.stocks) {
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
        if (!mountedRef.current || requestId !== requestIds.current.stocks) {
          return;
        }
        setSectionError(
          "stocks",
          getErrorMessage(err, "Failed to load admin stocks.")
        );
      } finally {
        if (mountedRef.current && requestId === requestIds.current.stocks) {
          setLoadingStocks(false);
        }
      }
    },
    [clearSectionError, setSectionError, token]
  );

  const loadUsers = useCallback(
    async (page: number, search: string, role: "" | UserRole) => {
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
        if (!mountedRef.current || requestId !== requestIds.current.users) {
          return;
        }
        setUsersData(data);
      } catch (err) {
        if (!mountedRef.current || requestId !== requestIds.current.users) {
          return;
        }
        setSectionError("users", getErrorMessage(err, "Failed to load users."));
      } finally {
        if (mountedRef.current && requestId === requestIds.current.users) {
          setLoadingUsers(false);
        }
      }
    },
    [clearSectionError, setSectionError, token]
  );

  const loadActivity = useCallback(
    async (
      subTab: "orders" | "trades",
      page: number,
      search: string,
      status: "" | OrderStatus
    ) => {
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
          if (!mountedRef.current || requestId !== requestIds.current.activity) {
            return;
          }
          setOrdersData(data);
        } else {
          const data = await apiFetch<AdminTradesResponse>(
            `/api/admin/trades?${params.toString()}`,
            { token }
          );
          if (!mountedRef.current || requestId !== requestIds.current.activity) {
            return;
          }
          setTradesData(data);
        }
      } catch (err) {
        if (!mountedRef.current || requestId !== requestIds.current.activity) {
          return;
        }
        setSectionError(
          "activity",
          getErrorMessage(err, "Failed to load orders/trades.")
        );
      } finally {
        if (mountedRef.current && requestId === requestIds.current.activity) {
          setLoadingActivity(false);
        }
      }
    },
    [clearSectionError, setSectionError, token]
  );

  const loadTransactions = useCallback(
    async (page: number, type: "" | TransactionType, search: string) => {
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
          !mountedRef.current ||
          requestId !== requestIds.current.transactions
        ) {
          return;
        }
        setTxData(data);
      } catch (err) {
        if (
          !mountedRef.current ||
          requestId !== requestIds.current.transactions
        ) {
          return;
        }
        setSectionError(
          "transactions",
          getErrorMessage(err, "Failed to load transactions.")
        );
      } finally {
        if (
          mountedRef.current &&
          requestId === requestIds.current.transactions
        ) {
          setLoadingTransactions(false);
        }
      }
    },
    [clearSectionError, setSectionError, token]
  );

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
    if (activeTab !== "overview") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadOverview();
    });
    return () => {
      active = false;
    };
  }, [activeTab, loadOverview]);

  useEffect(() => {
    if (activeTab !== "stocks") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadStocks(debouncedStockSearch);
    });
    return () => {
      active = false;
    };
  }, [activeTab, debouncedStockSearch, loadStocks]);

  useEffect(() => {
    if (activeTab !== "users") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadUsers(usersPage, debouncedUserSearch, userRoleFilter);
    });
    return () => {
      active = false;
    };
  }, [activeTab, debouncedUserSearch, loadUsers, userRoleFilter, usersPage]);

  useEffect(() => {
    if (activeTab !== "orders") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadActivity(
          activitySubTab,
          activityPage,
          debouncedActivitySearch,
          orderStatusFilter
        );
      }
    });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    activityPage,
    activitySubTab,
    debouncedActivitySearch,
    loadActivity,
    orderStatusFilter,
  ]);

  useEffect(() => {
    if (activeTab !== "transactions") return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadTransactions(txPage, txTypeFilter, debouncedTxSearch);
    });
    return () => {
      active = false;
    };
  }, [activeTab, debouncedTxSearch, loadTransactions, txPage, txTypeFilter]);

  const handleToggleMarket = async (isMarketOpen: boolean) => {
    if (!beginBusy("market-status")) return;
    clearSectionMessages("market");
    try {
      await apiFetch("/api/admin/market-status", {
        method: "PATCH",
        token,
        body: JSON.stringify({ isMarketOpen }),
      });
      if (!mountedRef.current) return;
      setSectionSuccess(
        "market",
        isMarketOpen
          ? "Simulated PSX market is now OPEN."
          : "Simulated PSX market is now CLOSED (new orders & ticks paused)."
      );
      await loadOverview();
    } catch (err) {
      if (!mountedRef.current) return;
      setSectionError(
        "market",
        getErrorMessage(err, "Failed to update market status.")
      );
    } finally {
      endBusy("market-status");
    }
  };

  const handleManualTick = async () => {
    if (!beginBusy("market-tick")) return;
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
      if (!mountedRef.current) return;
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
      if (!mountedRef.current) return;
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
      if (!mountedRef.current) return;
      setSectionSuccess(
        "stocks",
        `Added simulated stock ${symbol} and invalidated Redis market cache.`
      );
      setNewStock((prev) => ({
        symbol: "",
        name: "",
        sector: prev.sector,
        currentPrice: "",
        previousClose: "",
      }));
      await loadStocks(debouncedStockSearch);
    } catch (err) {
      if (!mountedRef.current) return;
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
    const busy = `stock-${stock.id}`;
    if (!beginBusy(busy)) return;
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
      if (!mountedRef.current) return;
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
      if (!mountedRef.current) return;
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
    const busy = `user-${target.id}`;
    if (!beginBusy(busy)) return;
    clearSectionMessages("users");
    try {
      await apiFetch(`/api/admin/users/${target.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(patch),
      });
      if (!mountedRef.current) return;
      setSectionSuccess("users", `Updated user ${target.email}.`);
      await loadUsers(usersPage, debouncedUserSearch, userRoleFilter);
    } catch (err) {
      if (!mountedRef.current) return;
      setSectionError(
        "users",
        getErrorMessage(err, "Failed to update user.")
      );
    } finally {
      endBusy(busy);
    }
  };

  const handleAdminCancelOrder = async (orderId: string) => {
    const busy = `cancel-${orderId}`;
    if (!beginBusy(busy)) return;
    clearSectionMessages("activity");
    try {
      await apiFetch(`/api/admin/orders/${orderId}/cancel`, {
        method: "POST",
        token,
      });
      if (!mountedRef.current) return;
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
      if (!mountedRef.current) return;
      setSectionError(
        "activity",
        getErrorMessage(err, "Failed to cancel order.")
      );
    } finally {
      endBusy(busy);
    }
  };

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
          {ADMIN_TABS.map(([tabKey, label]) => (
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

      {activeTab === "overview" && (
        <AdminOverviewTab
          overview={overview}
          loadingOverview={loadingOverview}
          overviewMessage={messages.overview}
          marketMessage={messages.market}
          isBusy={isBusy}
          busyKey={busyKey}
          onRetry={() => void loadOverview()}
          onToggleMarket={(open) => void handleToggleMarket(open)}
          onManualTick={() => void handleManualTick()}
        />
      )}

      {activeTab === "stocks" && (
        <AdminStocksTab
          stocksData={stocksData}
          loadingStocks={loadingStocks}
          message={messages.stocks}
          stockSearch={stockSearch}
          newStock={newStock}
          stockEditPrices={stockEditPrices}
          stockDirtyIds={stockDirtyIds}
          isBusy={isBusy}
          busyKey={busyKey}
          onRetry={() => void loadStocks(debouncedStockSearch)}
          onStockSearchChange={setStockSearch}
          onNewStockChange={setNewStock}
          onCreateStock={(e) => void handleCreateStock(e)}
          onEditPriceChange={(stockId, value) => {
            setStockEditPrices((p) => ({ ...p, [stockId]: value }));
            markStockDirty(stockId, true);
          }}
          onUpdateStock={(stock, patch) => void handleUpdateStock(stock, patch)}
          onCancelStockEdit={handleCancelStockEdit}
        />
      )}

      {activeTab === "users" && (
        <AdminUsersTab
          currentUserId={userId}
          usersData={usersData}
          loadingUsers={loadingUsers}
          message={messages.users}
          userSearch={userSearch}
          userRoleFilter={userRoleFilter}
          usersPage={usersPage}
          isBusy={isBusy}
          busyKey={busyKey}
          onRetry={() =>
            void loadUsers(usersPage, debouncedUserSearch, userRoleFilter)
          }
          onUserSearchChange={setUserSearch}
          onUserRoleFilterChange={(role) => {
            setUserRoleFilter(role);
            setUsersPage(1);
          }}
          onPageChange={setUsersPage}
          onUpdateUser={(target, patch) => void handleUpdateUser(target, patch)}
        />
      )}

      {activeTab === "orders" && (
        <AdminActivityTab
          activitySubTab={activitySubTab}
          ordersData={ordersData}
          tradesData={tradesData}
          loadingActivity={loadingActivity}
          message={messages.activity}
          orderStatusFilter={orderStatusFilter}
          activitySearch={activitySearch}
          activityPage={activityPage}
          isBusy={isBusy}
          busyKey={busyKey}
          onRetry={() =>
            void loadActivity(
              activitySubTab,
              activityPage,
              debouncedActivitySearch,
              orderStatusFilter
            )
          }
          onSubTabChange={(sub) => {
            setActivitySubTab(sub);
            setActivityPage(1);
            clearSectionMessages("activity");
          }}
          onActivitySearchChange={setActivitySearch}
          onOrderStatusFilterChange={(status) => {
            setOrderStatusFilter(status);
            setActivityPage(1);
          }}
          onPageChange={setActivityPage}
          onCancelOrder={(orderId) => void handleAdminCancelOrder(orderId)}
        />
      )}

      {activeTab === "transactions" && (
        <AdminTransactionsTab
          txData={txData}
          loadingTransactions={loadingTransactions}
          message={messages.transactions}
          txTypeFilter={txTypeFilter}
          txSearch={txSearch}
          txPage={txPage}
          onRetry={() =>
            void loadTransactions(txPage, txTypeFilter, debouncedTxSearch)
          }
          onTxSearchChange={setTxSearch}
          onTxTypeFilterChange={(type) => {
            setTxTypeFilter(type);
            setTxPage(1);
          }}
          onPageChange={setTxPage}
        />
      )}
    </div>
  );
}
