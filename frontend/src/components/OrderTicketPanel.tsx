"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { formatPKR } from "@/data/mockDashboard";
import { useOrderAvailability } from "@/hooks/useOrderAvailability";
import { apiFetch } from "@/lib/api";
import { OrderSide, OrderType, StockPreview } from "@/types/market";
import { OrderMutationResponse, OrderRecord, TradeRecord } from "@/types/order";

interface OrderTicketPanelProps {
  stock: StockPreview;
  side: OrderSide;
  onSideChange: (side: OrderSide) => void;
  availableCash?: number;
  onOrderSuccess?: (order: OrderRecord) => void;
}

interface FeedbackState {
  scope: string;
  errorMessage?: string;
  order?: OrderRecord;
  trade?: TradeRecord | null;
}

const QUANTITY_PRESETS = [10, 50, 100, 500];

function getOrderFeedbackTitle(
  order: OrderRecord,
  trade: TradeRecord | null
): string {
  if (trade) return `Trade Executed (${order.status})`;
  if (order.status === "REJECTED") return "Order Rejected";
  if (order.status === "CANCELLED") return "Order Cancelled";
  if (order.orderType === "LIMIT") {
    if (order.status === "OPEN" || order.status === "PENDING") {
      return `Limit Order Placed (${order.status})`;
    }
    return `Limit Order (${order.status})`;
  }
  return `Market Order (${order.status})`;
}

export function OrderTicketPanel({
  stock,
  side,
  onSideChange,
  availableCash,
  onOrderSuccess,
}: OrderTicketPanelProps) {
  const { user, token, refreshProfile } = useAuth();
  const { connectionState, marketStatus } = useRealtime();
  const {
    availability,
    loading: availabilityLoading,
    error: availabilityError,
    refresh: refreshAvailability,
  } = useOrderAvailability(stock.symbol);

  const [orderType, setOrderType] = useState<OrderType>("MARKET");
  const [quantityInput, setQuantityInput] = useState<string>("100");
  const [limitPriceInput, setLimitPriceInput] = useState<string>(
    stock.price.toFixed(2)
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const feedbackScope = `${stock.symbol}:${side}`;
  const scopedFeedback = feedback?.scope === feedbackScope ? feedback : null;
  const errorMessage = scopedFeedback?.errorMessage ?? null;
  const createdOrder = scopedFeedback?.order ?? null;
  const executedTrade = scopedFeedback?.trade ?? null;

  const sessionRef = useRef({
    key: `${user?.id ?? ""}:${token ?? ""}`,
  });

  useEffect(() => {
    sessionRef.current.key = `${user?.id ?? ""}:${token ?? ""}`;
  }, [user?.id, token]);

  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );

  const parsedQuantity = Number.parseInt(quantityInput, 10);
  const validQuantity =
    Number.isInteger(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 0;

  const parsedLimitPrice = Number(limitPriceInput);
  const effectivePrice =
    orderType === "MARKET"
      ? stock.price
      : Number.isFinite(parsedLimitPrice) && parsedLimitPrice > 0
      ? parsedLimitPrice
      : 0;

  const estimatedTotal = Number((effectivePrice * validQuantity).toFixed(2));
  const isBuy = side === "BUY";

  const buyingPower = availability?.availableBuyingPower ?? availableCash;
  const hasBuyingPower =
    typeof buyingPower === "number" && Number.isFinite(buyingPower);
  const reservedCash = availability?.reservedCash ?? 0;
  const unblockedShares = availability?.unblockedShares ?? 0;
  const ownedShares = availability?.ownedShares ?? 0;
  // Prefer the live socket status, otherwise the server-confirmed availability.
  // Unknown status (disconnected and not loaded yet) must not be treated as open.
  const isMarketOpen =
    connectionState === "connected"
      ? marketStatus === "SIMULATED_OPEN"
      : availability
      ? availability.isMarketOpen
      : null;

  const clearFeedback = () => setFeedback(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const requestScope = feedbackScope;
    const requestSessionKey = sessionRef.current.key;

    if (!user || !token) {
      setFeedback({
        scope: requestScope,
        errorMessage: "Please sign in to place simulated orders.",
      });
      return;
    }

    if (!/^\d+$/.test(quantityInput.trim()) || validQuantity <= 0) {
      setFeedback({
        scope: requestScope,
        errorMessage: "Quantity must be a positive whole number of shares.",
      });
      return;
    }

    if (orderType === "LIMIT") {
      if (!Number.isFinite(parsedLimitPrice) || parsedLimitPrice <= 0) {
        setFeedback({
          scope: requestScope,
          errorMessage: "Enter a valid positive limit price.",
        });
        return;
      }
      if (
        Math.abs(parsedLimitPrice - Math.round(parsedLimitPrice * 100) / 100) >
        1e-6
      ) {
        setFeedback({
          scope: requestScope,
          errorMessage: "Limit price can have at most 2 decimal places.",
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await apiFetch<OrderMutationResponse>("/api/orders", {
        method: "POST",
        token,
        body: JSON.stringify({
          symbol: stock.symbol,
          side,
          orderType,
          quantity: validQuantity,
          ...(orderType === "LIMIT" ? { limitPrice: parsedLimitPrice } : {}),
        }),
      });

      if (!mountedRef.current) return;
      // Ignore responses that arrive after logout or a user switch.
      if (sessionRef.current.key !== requestSessionKey) return;

      setFeedback({
        scope: requestScope,
        order: result.order,
        trade: result.trade ?? null,
      });
      // Release the submit state immediately; these refreshes only update
      // secondary UI and should not block the success feedback.
      void Promise.allSettled([refreshAvailability(), refreshProfile()]);
      onOrderSuccess?.(result.order);
    } catch (err) {
      if (!mountedRef.current) return;
      if (sessionRef.current.key !== requestSessionKey) return;
      setFeedback({
        scope: requestScope,
        errorMessage:
          err instanceof Error ? err.message : "Failed to place order.",
      });
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const orderWasRejected =
    createdOrder?.status === "REJECTED" ||
    createdOrder?.status === "CANCELLED";

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="grid grid-cols-2 border-b border-slate-200">
        <button
          type="button"
          aria-pressed={isBuy}
          onClick={() => {
            onSideChange("BUY");
            clearFeedback();
          }}
          className={`py-2.5 text-sm font-semibold transition-colors ${
            isBuy
              ? "border-b-2 border-b-blue-600 bg-blue-50/60 text-blue-700"
              : "text-slate-500 hover:bg-slate-50"
          }`}
        >
          BUY {stock.symbol}
        </button>
        <button
          type="button"
          aria-pressed={!isBuy}
          onClick={() => {
            onSideChange("SELL");
            clearFeedback();
          }}
          className={`py-2.5 text-sm font-semibold transition-colors ${
            !isBuy
              ? "border-b-2 border-b-rose-600 bg-rose-50/60 text-rose-700"
              : "text-slate-500 hover:bg-slate-50"
          }`}
        >
          SELL {stock.symbol}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-4">
        {isMarketOpen === false && (
          <div
            role="status"
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
          >
            Simulated market is currently closed. New orders are paused.
          </div>
        )}
        {isMarketOpen === null && user && (
          <div
            role="status"
            className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600"
          >
            Waiting for simulated market status...
          </div>
        )}
        {availabilityError && user && (
          <p role="status" className="text-[11px] text-rose-600">
            {availabilityError}
          </p>
        )}

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Order Type</span>
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
            {(["MARKET", "LIMIT"] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={orderType === type}
                onClick={() => {
                  setOrderType(type);
                  clearFeedback();
                  if (type === "LIMIT") {
                    setLimitPriceInput(stock.price.toFixed(2));
                  }
                }}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  orderType === type
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="order-qty"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Quantity (Shares)
            </label>
            <input
              id="order-qty"
              type="number"
              min={1}
              step={1}
              value={quantityInput}
              onChange={(e) => {
                setQuantityInput(e.target.value);
                clearFeedback();
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="order-price"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              {orderType === "MARKET" ? "Market Price (PKR)" : "Limit Price (PKR)"}
            </label>
            <input
              id="order-price"
              type="number"
              min={0.01}
              step={0.01}
              disabled={orderType === "MARKET"}
              value={
                orderType === "MARKET"
                  ? stock.price.toFixed(2)
                  : limitPriceInput
              }
              onChange={(e) => {
                setLimitPriceInput(e.target.value);
                clearFeedback();
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUANTITY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuantityInput(String(preset));
                clearFeedback();
              }}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 hover:bg-slate-100"
            >
              {preset} sh
            </button>
          ))}
        </div>

        <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs">
          <div className="flex items-start justify-between gap-3 text-slate-600">
            <span>Estimated Order Value</span>
            <span className="whitespace-nowrap font-mono font-semibold text-slate-900">
              {formatPKR(estimatedTotal)}
            </span>
          </div>

          {isBuy ? (
            <>
              <div className="flex items-start justify-between gap-3 text-slate-500">
                <span>Available Buying Power</span>
                <span className="whitespace-nowrap font-mono font-medium text-slate-700">
                  {hasBuyingPower
                    ? formatPKR(buyingPower as number)
                    : availabilityLoading
                    ? "Loading..."
                    : "Unavailable"}
                </span>
              </div>
              {reservedCash > 0 && (
                <div className="flex items-start justify-between gap-3 text-slate-400">
                  <span>Reserved in Open BUYs</span>
                  <span className="whitespace-nowrap font-mono">
                    {formatPKR(reservedCash)}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-start justify-between gap-3 text-slate-500">
              <span>Unblocked {stock.symbol} Shares</span>
              <span className="whitespace-nowrap font-mono font-medium text-slate-700">
                {availability
                  ? `${unblockedShares} / ${ownedShares}`
                  : availabilityLoading
                  ? "Loading..."
                  : "Unavailable"}
              </span>
            </div>
          )}
        </div>

        {user ? (
          <button
            type="submit"
            disabled={submitting || isMarketOpen !== true}
            className={`w-full rounded-lg py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
              isBuy
                ? "bg-blue-600 hover:bg-blue-700"
                : "bg-rose-600 hover:bg-rose-700"
            }`}
          >
            {submitting
              ? `Submitting ${side}...`
              : `Place ${side} ${orderType} Order`}
          </button>
        ) : (
          <div className="space-y-2">
            <Link
              href="/login"
              className="block w-full rounded-lg bg-blue-600 py-2.5 text-center text-sm font-semibold text-white hover:bg-blue-700"
            >
              Sign in to Place {side} Order
            </Link>
            <p className="text-center text-[11px] text-slate-500">
              New user?{" "}
              <Link href="/register" className="font-semibold text-blue-600 hover:underline">
                Register for Rs. 1,000,000 virtual cash
              </Link>
            </p>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700"
          >
            {errorMessage}
          </div>
        )}

        {createdOrder && (
          <div
            role={orderWasRejected ? "alert" : "status"}
            className={`space-y-1 rounded-md border p-3 text-xs ${
              orderWasRejected
                ? "border-rose-200 bg-rose-50 text-rose-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <div className="font-semibold">
              {getOrderFeedbackTitle(createdOrder, executedTrade)}
            </div>
            {executedTrade ? (
              <p>
                {executedTrade.side} {executedTrade.quantity}{" "}
                {executedTrade.symbol} filled @{" "}
                {formatPKR(executedTrade.price)} (Total:{" "}
                <span className="font-mono font-semibold">
                  {formatPKR(executedTrade.totalAmount)}
                </span>
                )
              </p>
            ) : (
              <p>
                {createdOrder.side} {createdOrder.quantity}{" "}
                {createdOrder.symbol} ({createdOrder.orderType}
                {createdOrder.limitPrice !== null
                  ? ` @ ${formatPKR(createdOrder.limitPrice)}`
                  : ` @ est. ${formatPKR(createdOrder.currentMarketPrice)}`}
                ) · {createdOrder.status}
              </p>
            )}
            <Link
              href="/orders"
              className={`inline-block font-semibold underline ${
                orderWasRejected ? "text-rose-700" : "text-emerald-700"
              }`}
            >
              View Orders &amp; Trade History →
            </Link>
          </div>
        )}
      </form>
    </div>
  );
}
