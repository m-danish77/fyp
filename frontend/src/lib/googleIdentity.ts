export interface GoogleCredentialResponse {
  credential?: string;
}

export interface GoogleIdConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}

export interface GoogleButtonOptions {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  width?: number;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (options: GoogleIdConfig) => void;
          renderButton: (
            parent: HTMLElement,
            options: GoogleButtonOptions
          ) => void;
        };
      };
    };
  }
}

export const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

export const GOOGLE_SIGN_IN_SCRIPT_ERROR =
  "Could not load Google sign-in. Check your internet connection and try again.";

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GIS_SCRIPT_SELECTOR = 'script[data-google-gsi="true"]';

/** Shared across mounts so the Google script is requested only once. */
let scriptPromise: Promise<void> | null = null;

/**
 * Loads Google Identity Services lazily and resolves when `window.google` is
 * ready. Concurrent callers share one promise, and a failed load can be retried.
 */
export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Google sign-in can only be loaded in the browser.")
    );
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }

  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise<void>((resolve, reject) => {
    const fail = (element: HTMLScriptElement) => {
      // Remove the failed tag so a later retry can create a fresh one.
      element.remove();
      scriptPromise = null;
      reject(new Error(GOOGLE_SIGN_IN_SCRIPT_ERROR));
    };

    const succeed = (element: HTMLScriptElement) => {
      if (!window.google?.accounts?.id) {
        fail(element);
        return;
      }
      element.dataset.loaded = "true";
      resolve();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      GIS_SCRIPT_SELECTOR
    );

    if (existing) {
      if (existing.dataset.loaded === "true" && window.google?.accounts?.id) {
        resolve();
        return;
      }

      existing.addEventListener("load", () => succeed(existing), {
        once: true,
      });
      existing.addEventListener("error", () => fail(existing), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = "true";

    script.addEventListener("load", () => succeed(script), { once: true });
    script.addEventListener("error", () => fail(script), { once: true });

    document.head.appendChild(script);
  });

  return scriptPromise;
}
