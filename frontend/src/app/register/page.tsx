"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { PasswordInput } from "@/components/PasswordInput";
import { PasswordRequirements } from "@/components/PasswordRequirements";
import { useGoogleSignIn } from "@/hooks/useGoogleSignIn";
import { ApiError } from "@/lib/api";
import { resendVerificationEmail } from "@/lib/authApi";
import { subscribeToAuthEvents } from "@/lib/authEvents";
import { getPasswordValidationError } from "@/lib/passwordPolicy";
import type { RegisterResponse } from "@/types/auth";

type ResendFeedback = {
  kind: "success" | "error";
  message: string;
};

export default function RegisterPage() {
  const router = useRouter();
  const { register, user, token, isLoading, isSessionRestoring } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [registered, setRegistered] = useState<RegisterResponse | null>(null);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<ResendFeedback | null>(
    null
  );
  const [verifiedElsewhere, setVerifiedElsewhere] = useState(false);

  const google = useGoogleSignIn({
    onStart: () => {
      setError(null);
      setVerifiedElsewhere(false);
      setResendFeedback(null);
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
        if (event === "email-verified") {
          setVerifiedElsewhere(true);
          setResendFeedback(null);
        }
      }),
    []
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || google.isPending) return;

    setError(null);
    setVerifiedElsewhere(false);
    setResendFeedback(null);

    const trimmedFullName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedFullName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }

    if (!trimmedEmail) {
      setError("Enter your email address first.");
      return;
    }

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
      const result = await register({
        fullName: trimmedFullName,
        email: trimmedEmail,
        password,
      });
      setVerifiedElsewhere(false);
      setRegistered(result);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to create account. Please ensure the backend server is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!registered || resending) return;
    setResending(true);
    setResendFeedback(null);
    try {
      const result = await resendVerificationEmail(registered.email);
      setResendFeedback({ kind: "success", message: result.message });
    } catch (err) {
      setResendFeedback({
        kind: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Unable to resend the verification email. Please try again.",
      });
    } finally {
      setResending(false);
    }
  };

  if (registered) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-5 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-600 text-lg text-white">
              {verifiedElsewhere ? "✓" : "✉"}
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {verifiedElsewhere ? "Email verified" : "Check your email"}
            </h1>
            {verifiedElsewhere ? (
              <p className="mt-2 text-sm text-slate-600">
                Your email address is verified. You can sign in now.
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                We sent a verification link to{" "}
                <span className="font-semibold text-slate-900">
                  {registered.email}
                </span>
                . Click it to activate your account before signing in.
              </p>
            )}
          </div>

          {verifiedElsewhere ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
            >
              Email verified in another tab. Use the sign-in link below to
              continue.
            </div>
          ) : (
            <>
              {!registered.verificationEmailSent && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
                >
                  The email could not be sent automatically. Use the resend
                  button below.
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                The link expires in {registered.verificationExpiresIn}. If you do
                not see the email, check your spam or junk folder.
              </div>

              {resendFeedback && (
                <p
                  role={
                    resendFeedback.kind === "error" ? "alert" : "status"
                  }
                  className={
                    resendFeedback.kind === "error"
                      ? "mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                      : "mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800"
                  }
                >
                  {resendFeedback.message}
                </p>
              )}

              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="mt-4 w-full rounded-lg border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                {resending ? "Sending..." : "Resend verification email"}
              </button>
            </>
          )}

          <p className="mt-5 text-center text-sm text-slate-500">
            {verifiedElsewhere ? "Ready to trade?" : "Already verified?"}{" "}
            <Link
              href="/login"
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
            PSX
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Create Simulator Account
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Start with{" "}
            <span className="font-semibold text-emerald-700">
              Rs. 1,000,000.00
            </span>{" "}
            virtual trading capital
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

        <GoogleSignInButton
          mode="signup"
          disabled={isBusy}
          dividerLabel="or sign up with email"
          onCredential={google.handleCredential}
          onError={google.handleError}
        />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="reg-name"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ali Raza"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ali.raza@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="reg-password"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Password
            </label>
            <PasswordInput
              id="reg-password"
              required
              autoComplete="new-password"
              aria-describedby="password-requirements"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
            />
            <PasswordRequirements password={password} />
          </div>

          <div>
            <label
              htmlFor="reg-confirm-password"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Confirm Password
            </label>
            <PasswordInput
              id="reg-confirm-password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
            />
            {confirmPassword.length > 0 && confirmPassword !== password && (
              <p className="mt-1 text-xs text-rose-600">
                Passwords do not match.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting
              ? "Creating Account..."
              : "Create Account & Claim Rs. 1,000,000"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-blue-600 hover:text-blue-700"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
