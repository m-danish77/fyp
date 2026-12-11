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
