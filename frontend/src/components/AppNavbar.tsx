"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRealtime } from "@/context/RealtimeContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FALLBACK_INDICES, formatPKR } from "@/data/mockDashboard";
import { API_BASE_URL, apiFetch } from "@/lib/api";
import { IndexPreview, MarketPreviewResponse } from "@/types/market";
import type { WsConnectionState } from "@/types/realtime";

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

function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function getConnectionPresentation(
  connectionState: WsConnectionState,
  apiConnected: boolean | null,
  marketStatus: "SIMULATED_OPEN" | "SIMULATED_CLOSED"
) {
  if (connectionState === "connected") {
    return {
      label:
        marketStatus === "SIMULATED_CLOSED" ? "WS · Closed" : "WS Live",
      tone: "bg-emerald-50 text-emerald-700",
      dotTone: "animate-pulse bg-emerald-500",
    };
  }
  if (apiConnected === true) {
    return {
      label: "API Live",
      tone: "bg-emerald-50 text-emerald-700",
      dotTone: "bg-emerald-500",
    };
  }
  if (apiConnected === false) {
    return {
      label: "Preview Mode",
      tone: "bg-slate-100 text-slate-600",
      dotTone: "bg-slate-400",
    };
  }
  return {
    label: "Connecting...",
    tone: "bg-blue-50 text-blue-700",
    dotTone: "bg-blue-500",
  };
}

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
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  // Tie the open panel to the route it was opened on. When the pathname
  // changes, normalize the state during render so navigating away (including
  // browser back/forward and returning to a previously visited pathname)
  // always leaves the menu closed without a setState-in-effect cycle.
  const [menuState, setMenuState] = useState<{
    open: boolean;
    pathname: string;
  }>({ open: false, pathname });
  if (menuState.pathname !== pathname) {
    setMenuState({ open: false, pathname });
  }
  const mobileMenuOpen = menuState.open && menuState.pathname === pathname;
  const setMobileMenuOpen = (open: boolean) =>
    setMenuState({ open, pathname });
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
    let cancelled = false;
    let inFlight = false;
    let requestId = 0;

    async function loadHeaderMarket() {
      if (cancelled || inFlight) return;
      inFlight = true;
      const currentRequestId = ++requestId;
      try {
        const data = await apiFetch<MarketPreviewResponse>(
          "/api/market/preview"
        );
        if (cancelled || currentRequestId !== requestId) return;
        if (Array.isArray(data.indices) && data.indices.length > 0) {
          setFallbackIndices(data.indices);
        }
        setApiConnected(true);
      } catch {
        if (!cancelled && currentRequestId === requestId) {
          setApiConnected(false);
        }
      } finally {
        inFlight = false;
      }
    }

    loadHeaderMarket();
    if (connectionState === "connected") {
      return () => {
        cancelled = true;
      };
    }

    const intervalId = window.setInterval(loadHeaderMarket, 30_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadHeaderMarket();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", loadHeaderMarket);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", loadHeaderMarket);
    };
  }, [connectionState]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const panel = menuPanelRef.current;
    const opener = menuButtonRef.current;
    if (!panel) return;

    const focusableSelector = [
      "a[href]",
      "button:not([disabled])",
      "input:not([disabled])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      '[tabindex]:not([tabindex="-1"])',
    ].join(",");
    const getFocusable = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(focusableSelector)).filter(
        (element) => element.getClientRects().length > 0
      );

    const initialFocusables = getFocusable();
    (initialFocusables[0] ?? panel).focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuState((state) => ({ ...state, open: false }));
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = getFocusable();
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (opener && document.contains(opener)) {
        const active = document.activeElement;
        if (
          !active ||
          active === document.body ||
          panel.contains(active) ||
          !document.contains(active)
        ) {
          opener.focus();
        }
      }
    };
  }, [mobileMenuOpen]);

  const connection = getConnectionPresentation(
    displayConnectionState,
    displayApiConnected,
    displayMarketStatus
  );

  return (
    <>
      <div
        className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-center text-[11px] font-medium leading-5 text-amber-900 sm:px-4 sm:text-xs"
        inert={mobileMenuOpen || undefined}
      >
        <span className="sm:hidden">
          Academic simulation · Virtual funds · Simulated market data
        </span>
        <span className="hidden sm:inline">
          Academic Simulation Only — Virtual Rs. 1,000,000 balance &amp;
          simulated PSX-inspired market data (not real-money trading or live PSX
          feeds).
        </span>
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="relative z-10 flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div
            className="flex min-w-0 items-center gap-6"
            inert={mobileMenuOpen || undefined}
          >
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2"
              aria-label="PSX Simulator dashboard"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-[11px] font-bold text-white">
                PSX
              </div>
              <div>
                <div className="text-sm font-bold leading-tight text-slate-900">
                  PSX Simulator
                </div>
                <div className="hidden text-[10px] font-medium uppercase tracking-wider text-slate-400 min-[380px]:block">
                  Virtual Trading
                </div>
              </div>
            </Link>

            {/* Index tickers only appear when there is genuinely room for
                them; below 1600px the account controls take priority. */}
            <div className="hidden items-center gap-5 border-l border-slate-200 pl-5 min-[1600px]:flex">
              {indices.map((idx) => {
                const up = idx.change >= 0;
                return (
                  <div key={idx.name} className="whitespace-nowrap text-xs">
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

          <nav
            className="hidden items-center gap-0.5 lg:flex"
            aria-label="Primary navigation"
            inert={mobileMenuOpen || undefined}
          >
            {NAV_LINKS.map((item) => {
              const isActive = isActivePath(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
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
                className={`rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors ${
                  pathname.startsWith("/admin")
                    ? "bg-purple-50 text-purple-700"
                    : "text-purple-700 hover:bg-purple-50"
                }`}
              >
                Admin
              </Link>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <div
              className="flex items-center gap-2 sm:gap-2.5"
              inert={mobileMenuOpen || undefined}
            >
              <ThemeToggle />

              <span
                className={`hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium xl:inline-flex ${connection.tone}`}
                title={`Backend API (${API_BASE_URL}) · Market: ${displayMarketStatus}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${connection.dotTone}`}
                />
                {connection.label}
              </span>

              <div className="hidden items-center gap-2 lg:flex">
              {hasMounted && !isLoading && user ? (
                <>
                  <Link
                    href="/funds"
                    className="hidden whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs transition-colors hover:border-blue-300 hover:bg-blue-50/40 2xl:block"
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
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    className="whitespace-nowrap rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Sign Up
                  </Link>
                </>
              )}
              </div>
            </div>

            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
              aria-haspopup="dialog"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
            >
              {mobileMenuOpen ? (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <>
            <button
              type="button"
              aria-label="Close menu"
              tabIndex={-1}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 z-0 cursor-default bg-slate-900/30 lg:hidden"
            />
            <div
              ref={menuPanelRef}
              id="mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile menu"
              tabIndex={-1}
              className="absolute inset-x-0 top-full z-10 max-h-[calc(100dvh-6rem)] overflow-y-auto border-t border-slate-200 bg-white px-3 pb-4 pt-3 shadow-xl outline-none lg:hidden"
            >
            <div className="mb-2 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-xs font-medium text-slate-500">
                Simulated market
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${connection.tone}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${connection.dotTone}`}
                />
                {connection.label}
              </span>
            </div>

            <nav aria-label="Mobile navigation" className="grid gap-1">
              {NAV_LINKS.map((item) => {
                const isActive = isActivePath(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-blue-50 text-blue-700"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              {hasMounted && user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                    pathname.startsWith("/admin")
                      ? "bg-purple-50 text-purple-700"
                      : "text-purple-700 hover:bg-purple-50"
                  }`}
                >
                  Admin control center
                </Link>
              )}
            </nav>

            <div className="mt-3 border-t border-slate-200 pt-3">
              {hasMounted && !isLoading && user ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {user.fullName}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {user.email}
                      </div>
                    </div>
                    <Link
                      href="/funds"
                      onClick={() => setMobileMenuOpen(false)}
                      className="ml-3 shrink-0 text-right"
                    >
                      <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        Cash
                      </div>
                      <div className="font-mono text-sm font-semibold text-emerald-700">
                        {formatPKR(account?.balance ?? 0)}
                      </div>
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/profile"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Profile
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        logout();
                      }}
                      className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      Logout
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg border border-slate-200 px-3 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg bg-blue-600 px-3 py-2.5 text-center text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </div>
          </>
        )}
      </header>
    </>
  );
}
