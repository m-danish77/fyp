"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { PasswordInput } from "@/components/PasswordInput";
import { useGoogleSignIn } from "@/hooks/useGoogleSignIn";
import { ApiError } from "@/lib/api";
import { resendVerificationEmail } from "@/lib/authApi";
import { subscribeToAuthEvents } from "@/lib/authEvents";

export default function LoginPage() {
  const router = useRouter();
  const { login, user, token, isLoading, isSessionRestoring } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const google = useGoogleSignIn({
    onStart: () => {
      setError(null);
      setNotice(null);
      setNeedsVerification(false);
    },
    onError: setError,
  });
  const isBusy = submitting || google.isPending;

  useEffect(() => {
    if (
      !isLoading &&
      !isSessionRestoring &&
      user &&
      token &&
      !submitting &&
      !google.isPending
    ) {
      router.replace("/");
    }
  }, [
    google.isPending,
    isLoading,
    isSessionRestoring,
    router,
    submitting,
    token,
    user,
  ]);

  useEffect(
    () =>
      subscribeToAuthEvents((event) => {
        setError(null);
        setNeedsVerification(false);
        setNotice(
          event === "email-verified"
            ? "Your email was verified in another tab. Sign in with your password."
            : "Your password was reset in another tab. Sign in with your new password."
        );
      }),
    []
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || google.isPending) return;

    setError(null);
    setNotice(null);
    setNeedsVerification(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address first.");
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: trimmedEmail, password });
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setNeedsVerification(err.code === "EMAIL_NOT_VERIFIED");
      } else {
        setError(
          "Unable to sign in. Please ensure the backend server is running."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resending) return;

    const trimmedEmail = email.trim();
    setNotice(null);
    if (!trimmedEmail) {
      setError("Enter your email address first.");
      return;
    }

    setResending(true);
    setError(null);
    try {
      const result = await resendVerificationEmail(trimmedEmail);
      setNotice(result.message);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to resend the verification email. Please try again."
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
            PSX
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Sign in to PSX Simulator
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Access your virtual Rs. 1,000,000 trading portfolio
          </p>
        </div>

        {notice && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800"
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {error}
          </div>
        )}

        {needsVerification && (
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || isBusy}
            className="mb-4 w-full rounded-lg border border-slate-300 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
          >
            {resending ? "Sending..." : "Resend verification email"}
          </button>
        )}

        <GoogleSignInButton
          disabled={isBusy}
          dividerLabel="or use email"
          onCredential={google.handleCredential}
          onError={google.handleError}
        />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="trader@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700"
              >
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
            />
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          New to PSX Simulator?{" "}
          <Link
            href="/register"
            className="font-semibold text-blue-600 hover:text-blue-700"
          >
            Create a free simulator account
          </Link>
        </p>
      </div>
    </div>
  );
}
