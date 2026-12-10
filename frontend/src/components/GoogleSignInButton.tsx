"use client";

import { useEffect, useRef } from "react";

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";
const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GIS_SCRIPT_SELECTOR = 'script[data-google-gsi="true"]';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}

interface GoogleButtonOptions {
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

interface GoogleSignInButtonProps {
  mode?: "signin" | "signup";
  disabled?: boolean;
  onCredential: (credential: string) => void | Promise<void>;
  onError: (message: string) => void;
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-5 w-5">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8 0 0 0 0 0 0l6.19 5.238C29.86 41.977 34.9 44 40 44c0 0 0 0 0 0 5.166 0 10-4 10-10 0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  mode = "signin",
  disabled = false,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !containerRef.current) return;

    const container = containerRef.current;
    let cancelled = false;

    const render = () => {
      if (cancelled || !window.google?.accounts?.id) return;

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (!response.credential) {
            onError(
              "Google did not return a sign-in credential. Please try again."
            );
            return;
          }
          void Promise.resolve(onCredential(response.credential)).catch(
            (error: unknown) => {
              onError(
                error instanceof Error
                  ? error.message
                  : "Google sign-in failed. Please try again."
              );
            }
          );
        },
      });

      window.google.accounts.id.renderButton(container, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: mode === "signup" ? "signup_with" : "signin_with",
        shape: "rectangular",
        logo_alignment: "left",
        width: Math.min(
          400,
          Math.max(240, Math.round(container.clientWidth || 360))
        ),
      });
    };

    const existing = document.querySelector<HTMLScriptElement>(
      GIS_SCRIPT_SELECTOR
    );
    if (existing) {
      if (existing.dataset.loaded === "true") {
        render();
        return () => {
          cancelled = true;
        };
      }
      const handleExistingLoad = () => render();
      existing.addEventListener("load", handleExistingLoad);
      return () => {
        cancelled = true;
        existing.removeEventListener("load", handleExistingLoad);
      };
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = "true";

    const handleLoad = () => {
      script.dataset.loaded = "true";
      render();
    };
    const handleScriptError = () => {
      onError(
        "Could not load Google sign-in. Check your internet connection and try again."
      );
    };

    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleScriptError);
    document.head.appendChild(script);

    return () => {
      cancelled = true;
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleScriptError);
    };
  }, [mode, onCredential, onError]);

  if (!GOOGLE_CLIENT_ID) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          onError(
            "Google sign-in is not configured yet. Add NEXT_PUBLIC_GOOGLE_CLIENT_ID to frontend/.env.local and GOOGLE_CLIENT_ID to backend/.env, then restart both servers."
          )
        }
        className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GoogleLogo />
        Continue with Google
      </button>
    );
  }

  return (
    <div className={disabled ? "pointer-events-none opacity-60" : ""}>
      <div ref={containerRef} className="flex w-full justify-center" />
    </div>
  );
}
