import { apiFetch } from "./api";
import type {
  PasswordResetRequestResponse,
  PasswordResetResponse,
  ResendVerificationResponse,
  VerifyEmailResponse,
} from "@/types/auth";

/**
 * Requests a new verification link for an email address. The API always returns
 * a generic message so the endpoint cannot be used to probe registered emails.
 */
export function resendVerificationEmail(email: string) {
  return apiFetch<ResendVerificationResponse>("/api/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/**
 * Confirms an email address using the token from a verification link.
 */
export function verifyEmailToken(token: string) {
  return apiFetch<VerifyEmailResponse>(
    `/api/auth/verify-email?token=${encodeURIComponent(token)}`
  );
}

/**
 * Requests a password reset link. The API always returns the same generic
 * message so the endpoint cannot be used to probe registered emails.
 */
export function requestPasswordReset(email: string) {
  return apiFetch<PasswordResetRequestResponse>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/**
 * Applies a new password using the token from the reset email.
 */
export function resetPassword(token: string, password: string) {
  return apiFetch<PasswordResetResponse>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}
