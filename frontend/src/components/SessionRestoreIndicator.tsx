"use client";

import { useEffect, useState } from "react";
import { PROFILE_REQUEST_ATTEMPTS, useAuth } from "@/context/AuthContext";

/**
 * A normal session restore finishes in well under a second, so wait briefly
 * before showing anything to avoid a distracting flash on every page load.
 */
const SHOW_DELAY_MS = 900;

/**
 * Non-blocking status card shown only while an already signed-in user's saved
 * session is being revalidated against a slow or sleeping backend.
 */
export function SessionRestoreIndicator() {
  const { user, isSessionRestoring, sessionRestoreAttempt } = useAuth();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isSessionRestoring) return;

    const timer = window.setTimeout(() => setVisible(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [isSessionRestoring]);

  // Visitors without a saved session never see this. This is strictly a
  // "your session is being restored" indicator for signed-in users.
  if (!user || !isSessionRestoring || !visible) {
    return null;
  }

  const retrying = sessionRestoreAttempt > 0;
  const maxRetries = PROFILE_REQUEST_ATTEMPTS - 1;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 sm:inset-x-auto sm:right-6 sm:justify-end">
      <div
        role="status"
        aria-live="polite"
        className="flex w-full max-w-sm items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-lg shadow-slate-900/10"
      >
        <span
          aria-hidden="true"
          className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center"
        >
          <span className="absolute h-8 w-8 animate-ping rounded-full bg-blue-500/20 motion-reduce:animate-none" />
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent motion-reduce:animate-none" />
        </span>

        <div className="min-w-0">
          <p className="flex items-center gap-1 text-sm font-semibold text-slate-900">
            <span>
              {retrying
                ? "Waking up the server"
                : "Reconnecting to your session"}
            </span>
            <span aria-hidden="true" className="flex items-end gap-0.5 pb-0.5">
              <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none [animation-delay:0ms]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none [animation-delay:150ms]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none [animation-delay:300ms]" />
            </span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {retrying
              ? `Retry ${sessionRestoreAttempt} of ${maxRetries}. Your saved session is safe.`
              : "If the server was asleep, this can take a moment. Your saved session is safe."}
          </p>
        </div>
      </div>
    </div>
  );
}
