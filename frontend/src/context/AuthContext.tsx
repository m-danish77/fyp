"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { apiFetch } from "@/lib/api";
import {
  AccountSummary,
  AuthProfileResponse,
  AuthResponse,
  AuthUser,
} from "@/types/auth";

const TOKEN_STORAGE_KEY = "psx_sim_token";

interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
}

interface LoginPayload {
  email: string;
  password: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  account: AccountSummary | null;
  token: string | null;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: { fullName: string; phone?: string | null }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setAccount(null);
  }, []);

  const loadMe = useCallback(
    async (activeToken: string) => {
      const profile = await apiFetch<AuthProfileResponse>("/api/auth/me", {
        token: activeToken,
      });
      setUser(profile.user);
      setAccount(profile.account);
    },
    []
  );

  useEffect(() => {
    let active = true;

    Promise.resolve().then(async () => {
      const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!saved) {
        if (active) setIsLoading(false);
        return;
      }

      try {
        await loadMe(saved);
        if (active) setToken(saved);
      } catch {
        if (active) clearSession();
      } finally {
        if (active) setIsLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [clearSession, loadMe]);

  const applyAuth = useCallback((res: AuthResponse) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
    setAccount(res.account);
  }, []);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await apiFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      applyAuth(res);
    },
    [applyAuth]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const res = await apiFetch<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      applyAuth(res);
    },
    [applyAuth]
  );

  const loginWithGoogle = useCallback(
    async (credential: string) => {
      const res = await apiFetch<AuthResponse>("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({ credential }),
      });
      applyAuth(res);
    },
    [applyAuth]
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    await loadMe(token);
  }, [loadMe, token]);

  const updateProfile = useCallback(
    async (payload: { fullName: string; phone?: string | null }) => {
      if (!token) return;
      const updated = await apiFetch<AuthProfileResponse>("/api/users/profile", {
        method: "PATCH",
        token,
        body: JSON.stringify(payload),
      });
      setUser(updated.user);
      setAccount(updated.account);
    },
    [token]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        account,
        token,
        isLoading,
        login,
        loginWithGoogle,
        register,
        logout,
        refreshProfile,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
