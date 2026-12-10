"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FALLBACK_INDICES, formatPKR } from "@/data/mockDashboard";
import { API_BASE_URL } from "@/lib/api";
import { IndexPreview, MarketPreviewResponse } from "@/types/market";

const subscribeToNothing = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

const NAV_LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/stocks", label: "Stocks" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/orders", label: "Orders" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/funds", label: "Funds" },
];

export function AppNavbar() {
  const pathname = usePathname();
  const { user, account, isLoading, logout } = useAuth();
  const {
    connectionState,
    indices: liveIndices,
    marketStatus,
  } = useRealtime();
  const [fallbackIndices, setFallbackIndices] =
    useState<IndexPreview[]>(FALLBACK_INDICES);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  // False during SSR and hydration, true once React is running on the client.
  const hasMounted = useSyncExternalStore(
    subscribeToNothing,
    getClientSnapshot,
    getServerSnapshot
  );

  // The first client render must match the server HTML. Live WebSocket data
  // can arrive before this Suspense boundary hydrates, so keep the static
  // fallback snapshot until after mount, then switch to the live values.
  const indices = !hasMounted
    ? FALLBACK_INDICES
    : connectionState === "connected" && liveIndices.length > 0
    ? liveIndices
    : fallbackIndices;

  const displayConnectionState = hasMounted ? connectionState : "connecting";
  const displayApiConnected = hasMounted ? apiConnected : null;
  const displayMarketStatus = hasMounted ? marketStatus : "SIMULATED_OPEN";

  useEffect(() => {
    let active = true;

    async function loadHeaderMarket() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/market/preview`);
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as MarketPreviewResponse;
          if (Array.isArray(data.indices) && data.indices.length > 0) {
            setFallbackIndices(data.indices);
          }
          setApiConnected(true);
        } else {
          setApiConnected(false);
        }
      } catch {
        if (active) setApiConnected(false);
      }
    }

    loadHeaderMarket();
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
        Academic Simulation Only — Virtual Rs. 1,000,000 balance &amp; simulated
        PSX-inspired market data (not real-money trading or live PSX feeds).
      </div>

      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-[11px] font-bold text-white">
                PSX
              </div>
              <div>
                <div className="text-sm font-bold leading-tight text-slate-900">
                  PSX Simulator
                </div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Virtual Trading
                </div>
              </div>
            </Link>

            <div className="hidden items-center gap-5 border-l border-slate-200 pl-5 xl:flex">
              {indices.map((idx) => {
                const up = idx.change >= 0;
                return (
                  <div key={idx.name} className="text-xs">
                    <span className="font-semibold text-slate-600">
                      {idx.name}
                    </span>{" "}
                    <span
                      className={`font-mono font-semibold ${
                        up ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {idx.value.toLocaleString("en-PK", {
                        minimumFractionDigits: 2,
                      })}
                    </span>{" "}
                    <span
                      className={`font-mono text-[11px] ${
                        up ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      ({up ? "+" : ""}
                      {idx.changePercent.toFixed(2)}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto">
            {NAV_LINKS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {hasMounted && user?.role === "ADMIN" && (
              <Link
                href="/admin"
                className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                  pathname.startsWith("/admin")
                    ? "bg-purple-50 text-purple-700"
                    : "text-purple-700 hover:bg-purple-50"
                }`}
              >
                Admin
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium md:inline-flex ${
                displayConnectionState === "connected"
                  ? "bg-emerald-50 text-emerald-700"
                  : displayApiConnected === true
                  ? "bg-emerald-50 text-emerald-700"
                  : displayApiConnected === false
                  ? "bg-slate-100 text-slate-600"
                  : "bg-blue-50 text-blue-700"
              }`}
              title={`Backend API (${API_BASE_URL}) · Market: ${displayMarketStatus}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  displayConnectionState === "connected"
                    ? "animate-pulse bg-emerald-500"
                    : displayApiConnected === true
                    ? "bg-emerald-500"
                    : displayApiConnected === false
                    ? "bg-slate-400"
                    : "bg-blue-500"
                }`}
              />
              {displayConnectionState === "connected"
                ? displayMarketStatus === "SIMULATED_CLOSED"
                  ? "WS · Closed"
                  : "WS Live"
                : displayApiConnected === true
                ? "API Live"
                : displayApiConnected === false
                ? "Preview Mode"
                : "Connecting..."}
            </span>

            {hasMounted && !isLoading && user ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/funds"
                  className="hidden rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs transition-colors hover:border-blue-300 hover:bg-blue-50/40 sm:block"
                  title="Manage Virtual Wallet & Funds"
                >
                  <span className="text-slate-500">Cash:</span>{" "}
                  <span className="font-mono font-semibold text-emerald-700">
                    {formatPKR(account?.balance ?? 0)}
                  </span>
                </Link>
                <Link
                  href="/profile"
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    pathname === "/profile"
                      ? "border-blue-300 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {user.fullName.split(" ")[0]}
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
