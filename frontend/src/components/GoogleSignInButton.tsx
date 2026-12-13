"use client";

import { useEffect, useRef } from "react";
import {
  GOOGLE_CLIENT_ID,
  GOOGLE_SIGN_IN_SCRIPT_ERROR,
  loadGoogleIdentityScript,
} from "@/lib/googleIdentity";

interface GoogleSignInButtonProps {
  mode?: "signin" | "signup";
  disabled?: boolean;
  dividerLabel?: string;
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

/**
 * Renders Google Identity Services' official button.
 *
 * The GSI script is loaded lazily and only once. Until
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured, development builds show a setup
 * notice while production hides the option entirely.
 */
export function GoogleSignInButton({
  mode = "signin",
  disabled = false,
  dividerLabel,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !containerRef.current) return;

    const container = containerRef.current;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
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

        // Strict Mode and re-renders can run this effect more than once.
        container.replaceChildren();
        const isDark = document.documentElement.classList.contains("dark");
        window.google.accounts.id.renderButton(container, {
          type: "standard",
          theme: isDark ? "filled_black" : "outline",
          size: "large",
          text: mode === "signup" ? "signup_with" : "signin_with",
          shape: "rectangular",
          logo_alignment: "left",
          width: Math.min(
            400,
            Math.max(240, Math.round(container.clientWidth || 360))
          ),
        });
      })
      .catch(() => {
        if (!cancelled) onError(GOOGLE_SIGN_IN_SCRIPT_ERROR);
      });

    return () => {
      cancelled = true;
      container.replaceChildren();
    };
  }, [mode, onCredential, onError]);

  if (!GOOGLE_CLIENT_ID) {
    if (process.env.NODE_ENV === "production") return null;

    return (
      <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
        <GoogleLogo />
        <span>
          Google sign-in is not configured. Add{" "}
          <code className="font-mono text-[11px] text-slate-800">
            NEXT_PUBLIC_GOOGLE_CLIENT_ID
          </code>{" "}
          to <code className="font-mono text-[11px] text-slate-800">frontend/.env.local</code>{" "}
          and{" "}
          <code className="font-mono text-[11px] text-slate-800">
            GOOGLE_CLIENT_ID
          </code>{" "}
          to <code className="font-mono text-[11px] text-slate-800">backend/.env</code>, then
          restart both servers.
        </span>
      </div>
    );
  }

  return (
    <div>
      <div className={disabled ? "pointer-events-none opacity-60" : ""}>
        <div ref={containerRef} className="flex w-full justify-center" />
      </div>

      {dividerLabel && (
        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-slate-200" />
          <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            {dividerLabel}
          </span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>
      )}
    </div>
  );
}
