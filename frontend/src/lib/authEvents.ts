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

function openChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return null;
  }
  try {
    return new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return null;
  }
}

export function publishAuthEvent(event: AuthEvent) {
  if (typeof window === "undefined") return;

  // Use exactly one transport per publish so subscribers receive the event
  // once. localStorage is the fallback for environments without a working
  // BroadcastChannel.
  const channel = openChannel();
  if (channel) {
    try {
      channel.postMessage(event);
      channel.close();
      return;
    } catch {
      try {
        channel.close();
      } catch {
        // Ignore cleanup failures on a broken channel.
      }
    }
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, event);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private mode.
  }
}

export function subscribeToAuthEvents(handler: (event: AuthEvent) => void) {
  if (typeof window === "undefined") return () => {};

  const channel = openChannel();
  if (channel) {
    channel.onmessage = (message: MessageEvent<unknown>) => {
      if (isAuthEvent(message.data)) handler(message.data);
    };
    return () => {
      channel.onmessage = null;
      channel.close();
    };
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && isAuthEvent(event.newValue)) {
      handler(event.newValue);
    }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener("storage", onStorage);
  };
}
