"use client";

/**
 * Small cross-tab channel for auth actions that happen in an email-link tab.
 * The original app tab (sign-up success or forgot-password success) listens so
 * it can update itself after the email tab closes.
 */
export type AuthEvent = "email-verified" | "password-reset";

const CHANNEL_NAME = "psx-auth-events";
const STORAGE_KEY = "psx-auth-event";

function isAuthEvent(value: unknown): value is AuthEvent {
  return value === "email-verified" || value === "password-reset";
}

export function publishAuthEvent(event: AuthEvent) {
  if (typeof window === "undefined") return;

  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(event);
    channel.close();
  }

  // Also mirror through localStorage for browsers/tabs where
  // BroadcastChannel is unavailable or isolated.
  try {
    window.localStorage.setItem(STORAGE_KEY, event);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private mode; BroadcastChannel still works.
  }
}

export function subscribeToAuthEvents(handler: (event: AuthEvent) => void) {
  if (typeof window === "undefined") return () => {};

  let channel: BroadcastChannel | null = null;
  if ("BroadcastChannel" in window) {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (message: MessageEvent<unknown>) => {
      if (isAuthEvent(message.data)) handler(message.data);
    };
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && isAuthEvent(event.newValue)) {
      handler(event.newValue);
    }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    channel?.close();
    window.removeEventListener("storage", onStorage);
  };
}
