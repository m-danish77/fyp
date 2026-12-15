"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Seconds the user gets to read the result before the tab closes itself. */
const AUTO_CLOSE_SECONDS = 6;

/**
 * Closes the current tab shortly after an email-link action completes.
 *
 * Browsers only allow scripts to close windows they opened, or top-level tabs
 * with a single history entry. Email links usually open in a fresh tab (so the
 * close works), but when the user pasted the link into an existing tab the
 * browser refuses. In that case the page keeps running and exposes a manual
 * fallback instead of appearing to do nothing.
 */
export function useAutoCloseTab() {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [closeBlocked, setCloseBlocked] = useState(false);
  const closeAttemptRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = useCallback(() => {
    setCloseBlocked(false);
    setSecondsLeft(AUTO_CLOSE_SECONDS);
  }, []);

  /** Cancels the countdown when the user wants to keep reading. */
  const keepOpen = useCallback(() => {
    setSecondsLeft(null);
  }, []);

  /** Retries closing from a click, which some browsers require. */
  const closeNow = useCallback(() => {
    window.close();
    if (closeAttemptRef.current !== null) {
      clearTimeout(closeAttemptRef.current);
    }
    closeAttemptRef.current = setTimeout(() => {
      closeAttemptRef.current = null;
      setCloseBlocked(true);
    }, 500);
  }, []);

  useEffect(
    () => () => {
      if (closeAttemptRef.current !== null) {
        clearTimeout(closeAttemptRef.current);
        closeAttemptRef.current = null;
      }
    },
    []
  );

  useEffect(() => {
    if (secondsLeft === null) return;

    if (secondsLeft > 0) {
      const timer = window.setTimeout(
        () =>
          setSecondsLeft((current) =>
            current === null ? null : current - 1
          ),
        1000
      );
      return () => window.clearTimeout(timer);
    }

    window.close();

    // If the tab is still alive after the attempt, the browser blocked it.
    const fallback = window.setTimeout(() => {
      setSecondsLeft(null);
      setCloseBlocked(true);
    }, 500);
    return () => window.clearTimeout(fallback);
  }, [secondsLeft]);

  return { secondsLeft, closeBlocked, start, keepOpen, closeNow };
}
