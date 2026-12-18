"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";

interface UseGoogleSignInOptions {
  /** Where to go after a successful Google sign-in. */
  redirectTo?: string;
  /** Clears page-specific messages before the request starts. */
  onStart?: () => void;
  onError: (message: string) => void;
}

/**
 * Shared Google sign-in behaviour for the login and registration pages. Owns
 * the pending state and navigation, while the page keeps control of its own
 * notices and validation errors.
 */
export function useGoogleSignIn({
  redirectTo = "/",
  onStart,
  onError,
}: UseGoogleSignInOptions) {
  const router = useRouter();
  const { loginWithGoogle } = useAuth();
  const [isPending, setIsPending] = useState(false);

  // Guards against duplicate credential callbacks (for example, a rapid
  // double click) and state updates after the page navigates away.
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);

  // Keep callbacks current without making the credential handler unstable,
  // which would re-render Google's button on every parent render.
  const onStartRef = useRef(onStart);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onStartRef.current = onStart;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleCredential = useCallback(
    async (credential: string) => {
      if (pendingRef.current) return;
      pendingRef.current = true;

      if (mountedRef.current) {
        onStartRef.current?.();
        setIsPending(true);
      }

      try {
        await loginWithGoogle(credential);
        if (mountedRef.current) {
          router.push(redirectTo);
        }
      } catch (error) {
        if (mountedRef.current) {
          onErrorRef.current(
            error instanceof Error
              ? error.message
              : "Google sign-in failed. Please try again."
          );
        }
      } finally {
        pendingRef.current = false;
        if (mountedRef.current) {
          setIsPending(false);
        }
      }
    },
    [loginWithGoogle, redirectTo, router]
  );

  const handleError = useCallback((message: string) => {
    if (!mountedRef.current) return;
    onErrorRef.current(message);
  }, []);

  return { handleCredential, handleError, isPending };
}
