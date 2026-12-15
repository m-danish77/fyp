"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { requestPasswordReset } from "@/lib/authApi";
import { subscribeToAuthEvents } from "@/lib/authEvents";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetElsewhere, setResetElsewhere] = useState(false);

  useEffect(
    () =>
      subscribeToAuthEvents((event) => {
        if (event === "password-reset") setResetElsewhere(true);
      }),
    []
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    setMessage(null);
    setResetElsewhere(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address first.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await requestPasswordReset(trimmedEmail);
      setMessage(result.message);
      setSubmittedEmail(trimmedEmail);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to send the reset link. Please ensure the backend server is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setSubmittedEmail(null);
    setMessage(null);
    setError(null);
    setResetElsewhere(false);
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        {submittedEmail ? (
          <>
            <div role="status" className="mb-5 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-600 text-lg text-white">
                {resetElsewhere ? "✓" : "✉"}
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                {resetElsewhere ? "Password reset" : "Check your email"}
              </h1>
              {resetElsewhere ? (
                <p className="mt-2 text-sm text-slate-600">
                  Your password was reset in another tab. Sign in with your new
                  password.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-sm text-slate-600">{message}</p>
                  <p className="mt-2 text-sm text-slate-600">
                    If an account exists for{" "}
                    <span className="font-semibold text-slate-900">
                      {submittedEmail}
                    </span>
                    , open the link in that inbox to choose a new password.
                  </p>
                </>
              )}
            </div>

            {!resetElsewhere && (
              <>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  The link expires in 30 minutes. If you do not see the email,
                  check your spam or junk folder.
                </div>

                {process.env.NODE_ENV !== "production" && (
                  <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Running locally without Gmail configured? The reset link is
                    printed in the backend console.
                  </p>
                )}
              </>
            )}

            <div className="mt-5 space-y-3">
              <Link
                href="/login"
                className="block w-full rounded-lg bg-blue-600 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-blue-700"
              >
                Back to sign in
              </Link>
              <button
                type="button"
                onClick={resetForm}
                className="w-full rounded-lg border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                Use a different email
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mb-5 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
                PSX
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Reset your password
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Enter the email address for your account and we will send you a
                reset link.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-email"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="trader@example.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
              >
                {submitting ? "Sending reset link..." : "Send Reset Link"}
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-slate-500">
              Remembered your password?{" "}
              <Link
                href="/login"
                className="font-semibold text-blue-600 hover:text-blue-700"
              >
                Back to sign in
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
