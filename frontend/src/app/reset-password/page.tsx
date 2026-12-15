"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { PasswordRequirements } from "@/components/PasswordRequirements";
import { useAutoCloseTab } from "@/hooks/useAutoCloseTab";
import { ApiError } from "@/lib/api";
import { resetPassword } from "@/lib/authApi";
import { publishAuthEvent } from "@/lib/authEvents";
import { getPasswordValidationError } from "@/lib/passwordPolicy";

function ResetPasswordCard({
  token,
  children,
}: {
  token: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        {!token ? (
          <>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-600 text-xl text-white">
              !
            </div>
            <h1 className="text-center text-xl font-bold text-slate-900">
              Invalid reset link
            </h1>
            <p className="mt-2 text-center text-sm text-slate-600">
              This password reset link is missing its token. Request a new link
              from the sign-in page.
            </p>
            <p className="mt-2 text-center text-xs text-slate-500">
              If you do not see the new email, check your spam or junk folder.
            </p>
            <Link
              href="/forgot-password"
              className="mt-6 block w-full rounded-lg bg-blue-600 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              Request a new link
            </Link>
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

function ResetPasswordContent() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { secondsLeft, closeBlocked, start, keepOpen, closeNow } =
    useAutoCloseTab();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const passwordError = getPasswordValidationError(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await resetPassword(token, password);
      setSuccessMessage(result.message);
      setPassword("");
      setConfirmPassword("");
      publishAuthEvent("password-reset");
      start();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to reset your password. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (successMessage) {
    return (
      <ResetPasswordCard token={token}>
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-xl text-white">
          ✓
        </div>
        <h1 className="text-center text-xl font-bold text-slate-900">
          Password reset
        </h1>
        <p role="status" className="mt-2 text-center text-sm text-slate-600">
          {successMessage}
        </p>
        <Link
          href="/login"
          className="mt-6 block w-full rounded-lg bg-blue-600 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-blue-700"
        >
          Go to sign in
        </Link>

        {secondsLeft !== null && (
          <p className="mt-4 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
            This tab will close automatically in {secondsLeft} second
            {secondsLeft === 1 ? "" : "s"}.{" "}
            <button
              type="button"
              onClick={keepOpen}
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Keep it open
            </button>
          </p>
        )}

        {closeBlocked && (
          <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Your browser blocked automatic closing.{" "}
            <button
              type="button"
              onClick={closeNow}
              className="font-semibold underline"
            >
              Close this tab
            </button>{" "}
            or{" "}
            <Link href="/login" className="font-semibold underline">
              continue to sign in
            </Link>
            .
          </p>
        )}
      </ResetPasswordCard>
    );
  }

  return (
    <ResetPasswordCard token={token}>
      <div className="mb-5 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
          PSX
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Choose a new password
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your reset link is valid for 30 minutes.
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
            htmlFor="reset-password"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            New Password
          </label>
          <PasswordInput
            id="reset-password"
            required
            autoComplete="new-password"
            aria-describedby="password-requirements"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Minimum 8 characters"
          />
          <PasswordRequirements password={password} />
        </div>

        <div>
          <label
            htmlFor="reset-confirm-password"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Confirm New Password
          </label>
          <PasswordInput
            id="reset-confirm-password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Re-enter your new password"
          />
          {confirmPassword.length > 0 && confirmPassword !== password && (
            <p className="mt-1 text-xs text-rose-600">Passwords do not match.</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
        >
          {submitting ? "Resetting password..." : "Reset Password"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-slate-500">
        <Link
          href="/login"
          className="font-semibold text-blue-600 hover:text-blue-700"
        >
          Back to sign in
        </Link>
      </p>
    </ResetPasswordCard>
  );
}

function ResetPasswordLoading() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-xl text-white">
          🔒
        </div>
        <h1 className="text-xl font-bold text-slate-900">Loading reset link</h1>
        <p className="mt-2 text-sm text-slate-600">
          Checking your password reset link...
        </p>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordLoading />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
