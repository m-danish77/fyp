import { apiFetch } from "./api";
import type {
  PasswordChangeConfirmResponse,
  PasswordChangeRequestResponse,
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
 * Validates the current password and asks the backend to email a confirmation
 * link. The password is not changed until that link is confirmed.
 */
export function requestPasswordChange(
  authToken: string,
  currentPassword: string,
  newPassword: string
) {
  return apiFetch<PasswordChangeRequestResponse>(
    "/api/auth/change-password/request",
    {
      method: "POST",
      token: authToken,
      body: JSON.stringify({ currentPassword, newPassword }),
    }
  );
}

/**
 * Applies a pending password change using the token from the confirmation email.
 */
export function confirmPasswordChange(token: string) {
  return apiFetch<PasswordChangeConfirmResponse>(
    "/api/auth/change-password/confirm",
    {
      method: "POST",
      body: JSON.stringify({ token }),
    }
  );
}
