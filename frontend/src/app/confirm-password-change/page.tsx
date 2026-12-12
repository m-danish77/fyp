"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ApiError } from "@/lib/api";
import { confirmPasswordChange } from "@/lib/authApi";

type ConfirmationState = "idle" | "confirming" | "success" | "error";

function ConfirmationCard({
  token,
  state,
  message,
  error,
  onConfirm,
}: {
  token: string;
  state: ConfirmationState;
  message: string | null;
  error: string | null;
  onConfirm: () => void;
}) {
  const heading = !token
    ? "Invalid link"
    : state === "success"
      ? "Password updated"
      : state === "error"
        ? "Confirmation failed"
        : "Confirm password change";

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
        <div
          className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full text-xl text-white ${
            state === "success"
              ? "bg-emerald-600"
              : state === "error" || !token
                ? "bg-rose-600"
                : "bg-blue-600"
          }`}
        >
          {state === "success" ? "✓" : state === "error" ? "!" : "🔒"}
        </div>

        <h1 className="text-xl font-bold text-slate-900">{heading}</h1>

        {!token && (
          <p className="mt-2 text-sm text-slate-600">
            This confirmation link is missing its token. Open the link from your
            email again.
          </p>
        )}

        {token && state === "success" && (
          <p className="mt-2 text-sm text-slate-600">{message}</p>
        )}

        {token && state === "error" && (
          <p className="mt-2 text-sm text-slate-600">{error}</p>
        )}

        {token && state === "idle" && (
          <>
            <p className="mt-2 text-sm text-slate-600">
              Click below to activate your new password. Your current password
              remains active until you confirm.
            </p>
            <button
              type="button"
              onClick={onConfirm}
              className="mt-6 w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              Confirm password change
            </button>
          </>
        )}

        {token && state === "confirming" && (
          <p className="mt-2 text-sm text-slate-600">
            Updating your password...
          </p>
        )}

        {token && (state === "success" || state === "error") && (
          <div className="mt-6 space-y-3">
            <Link
              href="/login"
              className="inline-block w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              Go to sign in
            </Link>
            <Link
              href="/profile"
              className="inline-block w-full rounded-lg border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              Back to profile
            </Link>
          </div>
        )}

        {state === "error" && (
          <p className="mt-4 text-xs text-slate-500">
            Links expire after 15 minutes. Request a new one from your profile.
          </p>
        )}
      </div>
    </div>
  );
}

function ConfirmPasswordChangeContent() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<ConfirmationState>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setState("confirming");
    setError(null);

    try {
      const result = await confirmPasswordChange(token);
      setMessage(result.message);
      setState("success");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to confirm the password change. Please try again."
      );
      setState("error");
    }
  };

  return (
    <ConfirmationCard
      token={token}
      state={state}
      message={message}
      error={error}
      onConfirm={handleConfirm}
    />
  );
}

function ConfirmationLoading() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-xl text-white">
          🔒
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Loading confirmation
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Checking your confirmation link...
        </p>
      </div>
    </div>
  );
}

export default function ConfirmPasswordChangePage() {
  return (
    <Suspense fallback={<ConfirmationLoading />}>
      <ConfirmPasswordChangeContent />
    </Suspense>
  );
}
