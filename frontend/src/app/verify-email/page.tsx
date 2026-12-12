"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAutoCloseTab } from "@/hooks/useAutoCloseTab";
import { ApiError } from "@/lib/api";
import { publishAuthEvent } from "@/lib/authEvents";
import { verifyEmailToken } from "@/lib/authApi";

type VerificationState = "loading" | "success" | "error";

function VerificationCard({
  state,
  message,
  secondsLeft = null,
  closeBlocked = false,
  onKeepOpen,
  onCloseNow,
}: {
  state: VerificationState;
  message: string | null;
  secondsLeft?: number | null;
  closeBlocked?: boolean;
  onKeepOpen?: () => void;
  onCloseNow?: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
        <div
          className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full text-xl text-white ${
            state === "success"
              ? "bg-emerald-600"
              : state === "error"
                ? "bg-rose-600"
                : "bg-blue-600"
          }`}
        >
          {state === "success" ? "✓" : state === "error" ? "!" : "…"}
        </div>

        <h1 className="text-xl font-bold text-slate-900">
          {state === "loading"
            ? "Verifying your email"
            : state === "success"
              ? "Email verified"
              : "Verification failed"}
        </h1>

        <p className="mt-2 text-sm text-slate-600">
          {state === "loading"
            ? "Please wait while we confirm your verification link."
            : message}
        </p>

        {state !== "loading" && (
          <Link
            href="/login"
            className="mt-6 inline-block w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          >
            Go to sign in
          </Link>
        )}

        {state === "success" && secondsLeft !== null && (
          <p className="mt-4 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
            This tab will close automatically in {secondsLeft} second
            {secondsLeft === 1 ? "" : "s"}.{" "}
            <button
              type="button"
              onClick={onKeepOpen}
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Keep it open
            </button>
          </p>
        )}

        {state === "success" && closeBlocked && (
          <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Your browser blocked automatic closing.{" "}
            <button
              type="button"
              onClick={onCloseNow}
              className="font-semibold underline"
            >
              Close this tab
            </button>
          </p>
        )}

        {state === "error" && (
          <p className="mt-4 text-xs text-slate-500">
            Open the login page and use “Resend verification email” to request a
            fresh link. If the new email does not arrive, check your spam or junk
            folder.
          </p>
        )}
      </div>
    </div>
  );
}

function VerifyEmailContent() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<VerificationState>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const { secondsLeft, closeBlocked, start, keepOpen, closeNow } =
    useAutoCloseTab();

  useEffect(() => {
    if (!token) return;

    let active = true;

    verifyEmailToken(token)
      .then((result) => {
        if (!active) return;
        setState("success");
        setMessage(result.message);
        publishAuthEvent("email-verified");
        start();
      })
      .catch((error) => {
        if (!active) return;
        setState("error");
        setMessage(
          error instanceof ApiError
            ? error.message
            : "Unable to verify this email address. Please try again."
        );
      });

    return () => {
      active = false;
    };
  }, [token, start]);

  // A link without a token never reaches the API; show the error directly.
  return token ? (
    <VerificationCard
      state={state}
      message={message}
      secondsLeft={secondsLeft}
      closeBlocked={closeBlocked}
      onKeepOpen={keepOpen}
      onCloseNow={closeNow}
    />
  ) : (
    <VerificationCard
      state="error"
      message="This verification link is missing its token."
    />
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerificationCard state="loading" message={null} />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
