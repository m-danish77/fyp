export type UserRole = "TRADER" | "ADMIN";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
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
