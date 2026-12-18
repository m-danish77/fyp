"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { TradeCard } from "@/components/TradeCard";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { formatPKR } from "@/data/mockDashboard";
import { apiFetch } from "@/lib/api";
import { formatDateTimeShort } from "@/lib/format";
import { OrderSide } from "@/types/market";
import {
  BuyingPowerSummary,
  OrderMutationResponse,
  OrderRecord,
  OrdersListResponse,
  OrderStatus,
  TradeRecord,
  TradesListResponse,
  TradesSummary,
} from "@/types/order";

const STATUS_FILTERS: Array<{ label: string; value: OrderStatus | "ALL" }> = [
  { label: "All", value: "ALL" },
  { label: "Open", value: "OPEN" },
  { label: "Pending", value: "PENDING" },
  { label: "Partial", value: "PARTIAL" },
  { label: "Filled", value: "FILLED" },
  { label: "Cancelled", value: "CANCELLED" },
  { label: "Rejected", value: "REJECTED" },
];

const STATUS_BADGE_CLASSES: Record<OrderStatus, string> = {
  OPEN: "bg-blue-50 text-blue-700 border-blue-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  PARTIAL: "bg-indigo-50 text-indigo-700 border-indigo-200",
  FILLED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
};

function getOrderDisplayMetrics(order: OrderRecord) {
  const canCancel = order.status === "OPEN" || order.status === "PENDING";
  const displayPrice =
    order.averageFillPrice ?? order.limitPrice ?? order.currentMarketPrice;
  const displayValue =
    order.averageFillPrice !== null && order.filledQuantity > 0
      ? order.averageFillPrice * order.filledQuantity
      : order.estimatedValue;
  return { canCancel, displayPrice, displayValue };
}

type ActiveTab = "orders" | "trades";

export default function OrdersPage() {
  const { user, token } = useAuth();
  // Keying by session remounts the page on login/logout/user switch, clearing
  // previous account data and cancelling in-flight requests cleanly.
  return (
    <OrdersContent
      key={user && token ? `${user.id}:${token}` : "guest"}
    />
  );
}

function OrdersContent() {
  const { user, token, isLoading: authLoading, refreshProfile } = useAuth();
  const { lastOrderEvent, lastPortfolioEvent } = useRealtime();
  const userId = user?.id ?? null;
  const [activeTab, setActiveTab] = useState<ActiveTab>("orders");

  // Orders tab state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [buyingPower, setBuyingPower] = useState<BuyingPowerSummary | null>(
    null
  );
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const [sideFilter, setSideFilter] = useState<OrderSide | "ALL">("ALL");
  const [orderPage, setOrderPage] = useState<number>(1);
  const [orderTotalPages, setOrderTotalPages] = useState<number>(1);
  const [totalOrders, setTotalOrders] = useState<number>(0);

  // Trades tab state
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [tradesSummary, setTradesSummary] = useState<TradesSummary | null>(
    null
  );
  const [tradeSideFilter, setTradeSideFilter] = useState<OrderSide | "ALL">(
    "ALL"
  );
  const [tradePage, setTradePage] = useState<number>(1);
  const [tradeTotalPages, setTradeTotalPages] = useState<number>(1);
  const [totalTradesCount, setTotalTradesCount] = useState<number>(0);

  const [ordersLoading, setOrdersLoading] = useState<boolean>(false);
  const [tradesLoading, setTradesLoading] = useState<boolean>(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [tradesError, setTradesError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [realtimeRefreshKey, setRealtimeRefreshKey] = useState(0);

  const ordersRequestIdRef = useRef(0);
  const tradesRequestIdRef = useRef(0);
  const ordersAbortRef = useRef<AbortController | null>(null);
  const tradesAbortRef = useRef<AbortController | null>(null);
  const cancelRequestIdRef = useRef(0);
  // Ignore any order event that already existed before this page mounted so
  // navigating to /orders does not re-announce old executions or rejections.
  const lastHandledOrderEventAtRef = useRef<number | undefined>(
    lastOrderEvent?.receivedAtMs
  );

  const loadOrders = useCallback(async () => {
    if (!token) return;
    const requestId = ++ordersRequestIdRef.current;
    ordersAbortRef.current?.abort();
    const controller = new AbortController();
    ordersAbortRef.current = controller;

    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const params = new URLSearchParams({
        page: String(orderPage),
        limit: "15",
      });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (sideFilter !== "ALL") params.set("side", sideFilter);

      const res = await apiFetch<OrdersListResponse>(
        `/api/orders?${params.toString()}`,
        { token, signal: controller.signal }
      );
      if (requestId !== ordersRequestIdRef.current) return;
      setOrders(res.orders);
      setBuyingPower(res.buyingPower);
      const totalPages = Math.max(1, res.pagination.totalPages);
      setOrderTotalPages(totalPages);
      setTotalOrders(res.pagination.total);
      if (orderPage > totalPages) {
        setOrderPage(totalPages);
      }
    } catch (err) {
      if (
        requestId !== ordersRequestIdRef.current ||
        controller.signal.aborted
      ) {
        return;
      }
      setOrdersError(
        err instanceof Error ? err.message : "Failed to load orders."
      );
    } finally {
      if (requestId === ordersRequestIdRef.current) setOrdersLoading(false);
    }
  }, [orderPage, sideFilter, statusFilter, token]);

  const loadTrades = useCallback(async () => {
    if (!token) return;
    const requestId = ++tradesRequestIdRef.current;
    tradesAbortRef.current?.abort();
    const controller = new AbortController();
    tradesAbortRef.current = controller;

    setTradesLoading(true);
    setTradesError(null);
    try {
      const params = new URLSearchParams({
        page: String(tradePage),
        limit: "15",
      });
      if (tradeSideFilter !== "ALL") params.set("side", tradeSideFilter);

      const res = await apiFetch<TradesListResponse>(
        `/api/trades?${params.toString()}`,
        { token, signal: controller.signal }
      );
      if (requestId !== tradesRequestIdRef.current) return;
      setTrades(res.trades);
      setTradesSummary(res.summary);
      const totalPages = Math.max(1, res.pagination.totalPages);
      setTradeTotalPages(totalPages);
      setTotalTradesCount(res.pagination.total);
      if (tradePage > totalPages) {
        setTradePage(totalPages);
      }
    } catch (err) {
      if (
        requestId !== tradesRequestIdRef.current ||
        controller.signal.aborted
      ) {
        return;
      }
      setTradesError(
        err instanceof Error ? err.message : "Failed to load trades."
      );
    } finally {
      if (requestId === tradesRequestIdRef.current) setTradesLoading(false);
    }
  }, [token, tradePage, tradeSideFilter]);

  useEffect(() => {
    if (!lastOrderEvent || !userId || !token) return;
    if (lastOrderEvent.userId && lastOrderEvent.userId !== userId) return;
    if (
      lastOrderEvent.receivedAtMs !== undefined &&
      lastHandledOrderEventAtRef.current === lastOrderEvent.receivedAtMs
    ) {
      return;
    }
    lastHandledOrderEventAtRef.current = lastOrderEvent.receivedAtMs;

    const updatedOrder = lastOrderEvent.order;
    const trade = lastOrderEvent.trade;
    Promise.resolve().then(() => {
      if (lastOrderEvent.buyingPower) {
        setBuyingPower(lastOrderEvent.buyingPower);
      }
      if (trade) {
        setNotice(
          `Real-Time Execution: ${trade.side} ${trade.quantity} ${trade.symbol} filled @ ${formatPKR(
            trade.price
          )}`
        );
      } else if (updatedOrder.status === "REJECTED") {
        setOrdersError(
          `Real-Time Order Rejected: ${updatedOrder.side} ${updatedOrder.quantity} ${updatedOrder.symbol}${
            updatedOrder.rejectionReason
              ? ` — ${updatedOrder.rejectionReason}`
              : ""
          }`
        );
      }
    });

    // Coalesce event bursts and refetch the active list so filters, page
    // bounds, totals and pagination stay authoritative.
    const timer = window.setTimeout(() => {
      setRealtimeRefreshKey((key) => key + 1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [lastOrderEvent, token, userId]);

  useEffect(() => {
    if (!lastPortfolioEvent || !userId || !token) return;
    if (lastPortfolioEvent.userId && lastPortfolioEvent.userId !== userId) {
      return;
    }
    Promise.resolve().then(() => {
      setBuyingPower({
        cashBalance: lastPortfolioEvent.summary.cashBalance,
        reservedCash: lastPortfolioEvent.summary.reservedCash,
        availableBuyingPower: lastPortfolioEvent.summary.availableBuyingPower,
      });
    });
  }, [lastPortfolioEvent, token, userId]);

  useEffect(() => {
    if (!userId || !token) return;
    let active = true;

    Promise.resolve().then(async () => {
      if (!active) return;
      if (activeTab === "orders") {
        await loadOrders();
      } else {
        await loadTrades();
      }
    });

    return () => {
      active = false;
      if (activeTab === "orders") {
        ordersRequestIdRef.current += 1;
        ordersAbortRef.current?.abort();
      } else {
        tradesRequestIdRef.current += 1;
        tradesAbortRef.current?.abort();
      }
    };
  }, [activeTab, loadOrders, loadTrades, realtimeRefreshKey, token, userId]);

  useEffect(
    () => () => {
      ordersRequestIdRef.current += 1;
      tradesRequestIdRef.current += 1;
      cancelRequestIdRef.current += 1;
      ordersAbortRef.current?.abort();
      tradesAbortRef.current?.abort();
    },
    []
  );

  const handleCancelOrder = async (orderId: string) => {
    if (!token || cancellingId !== null) return;
    const requestId = ++cancelRequestIdRef.current;
    setCancellingId(orderId);
    setOrdersError(null);
    setNotice(null);

    try {
      const res = await apiFetch<OrderMutationResponse>(
        `/api/orders/${encodeURIComponent(orderId)}`,
        {
          method: "DELETE",
          token,
        }
      );
      if (requestId !== cancelRequestIdRef.current) return;
      setBuyingPower(res.buyingPower);
      setOrders((prev) =>
        prev.map((order) =>
          order.id === res.order.id ? res.order : order
        )
      );
      setNotice(
        `Cancelled ${res.order.side} ${res.order.quantity} ${res.order.symbol} order.`
      );
      // Keep the cancel action locked until the list refresh settles so a
      // double click cannot fire a second cancel request.
      await Promise.allSettled([loadOrders(), refreshProfile()]);
    } catch (err) {
      if (requestId !== cancelRequestIdRef.current) return;
      setOrdersError(
        err instanceof Error ? err.message : "Failed to cancel order."
      );
    } finally {
      if (requestId === cancelRequestIdRef.current) setCancellingId(null);
    }
  };

  const showBuyingPower = (value: number | undefined) =>
    buyingPower && typeof value === "number" ? formatPKR(value) : "—";

  if (!authLoading && !user) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-10">
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-8 text-center">
          <h1 className="text-xl font-bold text-slate-900">
            Orders &amp; Trades
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Sign in or create an account to submit simulated BUY/SELL orders,
            manage open limit orders, and inspect executed trades.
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
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-6 sm:space-y-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Orders &amp; Executed Trades
          </h1>
          <p className="text-sm text-slate-500">
            Monitor simulated order status, manage open limit orders, and review
            filled trade executions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/stocks"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Browse Stocks
          </Link>
          <Link
            href="/"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Place Order
          </Link>
        </div>
      </div>

      {/* Tab switcher */}
      <div
        role="tablist"
        aria-label="Orders and trades"
        className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "orders"}
          onClick={() => {
            setActiveTab("orders");
            setOrdersError(null);
            setNotice(null);
          }}
          className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
            activeTab === "orders"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Orders
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "trades"}
          onClick={() => {
            setActiveTab("trades");
            setTradesError(null);
            setNotice(null);
          }}
          className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
            activeTab === "trades"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Executed Trades
        </button>
      </div>

      {activeTab === "orders" ? (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                Virtual Cash Balance
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900">
                {showBuyingPower(buyingPower?.cashBalance)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                Reserved in Open BUY Orders
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-700">
                {showBuyingPower(buyingPower?.reservedCash)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                Available Buying Power
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700">
                {showBuyingPower(buyingPower?.availableBuyingPower)}
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={statusFilter === f.value}
                  onClick={() => {
                    setStatusFilter(f.value);
                    setOrderPage(1);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    statusFilter === f.value
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={sideFilter}
                onChange={(e) => {
                  setSideFilter(e.target.value as OrderSide | "ALL");
                  setOrderPage(1);
                }}
                aria-label="Filter orders by side"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">All Sides</option>
                <option value="BUY">BUY Only</option>
                <option value="SELL">SELL Only</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  void loadOrders();
                }}
                disabled={ordersLoading}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {ordersLoading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          {ordersError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
            >
              {ordersError}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
            >
              {notice}
            </div>
          )}

          {orders.length === 0 && (
            <div
              role="status"
              className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500 shadow-xs"
            >
              {ordersLoading
                ? "Loading orders..."
                : "No orders found matching the selected filters."}
            </div>
          )}

          {/* Phones and tablets get order cards so status and the cancel action
              stay reachable without sideways scrolling through the wide table. */}
          <div className="space-y-3 lg:hidden">
            {orders.map((order) => {
              const { canCancel, displayPrice, displayValue } =
                getOrderDisplayMetrics(order);

              return (
                <article
                  key={order.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/stocks/${order.symbol}`}
                        className="text-sm font-bold text-blue-600 hover:underline"
                      >
                        {order.symbol}
                      </Link>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {formatDateTimeShort(order.createdAt)}
                      </div>
                    </div>
                    <span
                      className={`inline-block shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE_CLASSES[order.status]
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        order.side === "BUY"
                          ? "bg-blue-50 text-blue-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {order.side}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                      {order.orderType}
                    </span>
                    <span className="text-slate-400">
                      Qty {order.quantity.toLocaleString("en-PK")} (
                      {order.filledQuantity} filled)
                    </span>
                  </div>

                  <dl className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <dt className="text-slate-400">Price</dt>
                      <dd className="mt-0.5 font-mono text-slate-700">
                        {formatPKR(displayPrice)}
                      </dd>
                    </div>
                    <div className="text-right">
                      <dt className="text-slate-400">Value</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                        {formatPKR(displayValue)}
                      </dd>
                    </div>
                  </dl>

                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId !== null}
                      onClick={() => {
                        void handleCancelOrder(order.id);
                      }}
                      className="mt-3 w-full rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {cancellingId === order.id
                        ? "Cancelling..."
                        : "Cancel order"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          {orders.length > 0 && (
            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs lg:block">
              <table className="w-full min-w-[860px] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-4 py-3">Side</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Qty (Filled)</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">Value</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => {
                    const { canCancel, displayPrice, displayValue } =
                      getOrderDisplayMetrics(order);

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                          {formatDateTimeShort(order.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <Link
                            href={`/stocks/${order.symbol}`}
                            className="text-blue-600 hover:underline"
                          >
                            {order.symbol}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-semibold ${
                              order.side === "BUY"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {order.side}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-600">
                          {order.orderType}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-800">
                          {order.quantity.toLocaleString("en-PK")}{" "}
                          <span className="text-xs text-slate-400">
                            ({order.filledQuantity})
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-700">
                          {formatPKR(displayPrice)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-slate-900">
                          {formatPKR(displayValue)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGE_CLASSES[order.status]
                            }`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canCancel ? (
                            <button
                              type="button"
                              disabled={cancellingId !== null}
                              onClick={() => {
                                void handleCancelOrder(order.id);
                              }}
                              className="rounded-md border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                            >
                              {cancellingId === order.id
                                ? "Cancelling..."
                                : "Cancel"}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {orderTotalPages > 1 && (
            <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing page {orderPage} of {orderTotalPages} ({totalOrders}{" "}
                total orders)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={orderPage <= 1}
                  onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={orderPage >= orderTotalPages}
                  onClick={() =>
                    setOrderPage((p) => Math.min(orderTotalPages, p + 1))
                  }
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                Total Executed Trades
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900">
                {tradesSummary?.totalTrades ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                Total Buy Volume
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-blue-700">
                {formatPKR(tradesSummary?.totalBuyValue ?? 0)}
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                {(tradesSummary?.totalBuyShares ?? 0).toLocaleString("en-PK")}{" "}
                shares bought
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                Total Sell Volume
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700">
                {formatPKR(tradesSummary?.totalSellValue ?? 0)}
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                {(tradesSummary?.totalSellShares ?? 0).toLocaleString("en-PK")}{" "}
                shares sold
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Showing settled simulated trades executed by the trading engine.
            </div>
            <div className="flex items-center gap-2">
              <select
                value={tradeSideFilter}
                onChange={(e) => {
                  setTradeSideFilter(e.target.value as OrderSide | "ALL");
                  setTradePage(1);
                }}
                aria-label="Filter trades by side"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">All Sides</option>
                <option value="BUY">BUY Trades</option>
                <option value="SELL">SELL Trades</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  void loadTrades();
                }}
                disabled={tradesLoading}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {tradesLoading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          {tradesError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
            >
              {tradesError}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
            >
              {notice}
            </div>
          )}

          {trades.length === 0 && (
            <div
              role="status"
              className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500 shadow-xs"
            >
              {tradesLoading
                ? "Loading executed trades..."
                : "No executed trades yet. Place a MARKET order to see instant execution."}
            </div>
          )}

          <div className="space-y-3 lg:hidden">
            {trades.map((trade) => (
              <TradeCard key={trade.id} trade={trade} />
            ))}
          </div>

          {trades.length > 0 && (
            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs lg:block">
              <table className="w-full min-w-[720px] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Executed At</th>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-4 py-3">Side</th>
                    <th className="px-4 py-3">Order Type</th>
                    <th className="px-4 py-3 text-right">Quantity</th>
                    <th className="px-4 py-3 text-right">Fill Price</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trades.map((trade) => (
                    <tr key={trade.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateTimeShort(trade.executedAt)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <Link
                          href={`/stocks/${trade.symbol}`}
                          className="text-blue-600 hover:underline"
                        >
                          {trade.symbol}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            trade.side === "BUY"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {trade.side}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-600">
                        {trade.orderType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-800">
                        {trade.quantity.toLocaleString("en-PK")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-700">
                        {formatPKR(trade.price)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        {formatPKR(trade.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tradeTotalPages > 1 && (
            <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing page {tradePage} of {tradeTotalPages} ({totalTradesCount}{" "}
                total trades)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={tradePage <= 1}
                  onClick={() => setTradePage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={tradePage >= tradeTotalPages}
                  onClick={() =>
                    setTradePage((p) => Math.min(tradeTotalPages, p + 1))
                  }
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
