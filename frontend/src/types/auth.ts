export type UserRole = "TRADER" | "ADMIN";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface AccountSummary {
  id: string;
  balance: number;
  currency: string;
}

export interface AuthProfileResponse {
  user: AuthUser;
  account: AccountSummary | null;
}

export interface AuthResponse extends AuthProfileResponse {
  token: string;
}

export interface RegisterResponse extends AuthProfileResponse {
  message: string;
  email: string;
  verificationEmailSent: boolean;
  verificationExpiresIn: string;
}

export interface VerifyEmailResponse {
  message: string;
  email: string;
}

export interface ResendVerificationResponse {
  message: string;
}

export interface PasswordChangeRequestResponse {
  message: string;
  email: string;
  emailSent: boolean;
  expiresInMinutes: number;
}

export interface PasswordChangeConfirmResponse {
  message: string;
}
