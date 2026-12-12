"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { ApiError, apiFetch } from "@/lib/api";
import {
  AccountSummary,
  AuthProfileResponse,
  AuthResponse,
  AuthUser,
  RegisterResponse,
} from "@/types/auth";

const TOKEN_STORAGE_KEY = "psx_sim_token";
const PROFILE_STORAGE_KEY = "psx_sim_profile";

export const PROFILE_REQUEST_ATTEMPTS = 5;

interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
}

interface LoginPayload {
  email: string;
  password: string;
}

interface CachedProfile {
  user: AuthUser;
  account: AccountSummary | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  account: AccountSummary | null;
  token: string | null;
  isLoading: boolean;
  /** True while a saved session is being revalidated with the backend. */
  isSessionRestoring: boolean;
  /** Retry number (1-based) while the backend is unreachable, otherwise 0. */
  sessionRestoreAttempt: number;
  login: (payload: LoginPayload) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<RegisterResponse>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: { fullName: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readCachedProfile(): CachedProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as CachedProfile;
    if (!parsed?.user?.id) return null;

    return parsed;
  } catch {
    return null;
  }
}

function writeCachedProfile(
  user: AuthUser,
  account: AccountSummary | null
): void {
  localStorage.setItem(
    PROFILE_STORAGE_KEY,
    JSON.stringify({ user, account } satisfies CachedProfile)
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSessionRestoring, setIsSessionRestoring] =
    useState<boolean>(false);
  const [sessionRestoreAttempt, setSessionRestoreAttempt] =
    useState<number>(0);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setAccount(null);
  }, []);

  /**
   * Loads the authenticated profile. A sleeping backend (for example, a free
   * Render instance waking from idle) can return a transient failure, so retry
   * those instead of treating the saved session as invalid.
   *
   * `onRetry` is invoked with the upcoming retry number so the UI can show
   * progress while the backend wakes up.
   */
  const loadMe = useCallback(
    async (activeToken: string, onRetry?: (attempt: number) => void) => {
      let lastError: unknown;

      for (let attempt = 0; attempt < PROFILE_REQUEST_ATTEMPTS; attempt++) {
        try {
          const profile = await apiFetch<AuthProfileResponse>("/api/auth/me", {
            token: activeToken,
          });
          setUser(profile.user);
          setAccount(profile.account);
          writeCachedProfile(profile.user, profile.account);
          return;
        } catch (error) {
          lastError = error;
          const isTransient = !(error instanceof ApiError) || error.status >= 500;

          if (!isTransient || attempt === PROFILE_REQUEST_ATTEMPTS - 1) {
            throw error;
          }

          onRetry?.(attempt + 1);
          await wait(1500 * (attempt + 1));
        }
      }

      throw lastError;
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

      if (active) {
        setIsSessionRestoring(true);
        setSessionRestoreAttempt(0);
      }

      // Show the last known profile immediately, then validate it in the
      // background. This keeps the app usable while a cold backend wakes up.
      const cached = readCachedProfile();
      if (cached && active) {
        setUser(cached.user);
        setAccount(cached.account);
        setToken(saved);
        setIsLoading(false);
      }

      try {
        await loadMe(saved, (attempt) => {
          if (active) setSessionRestoreAttempt(attempt);
        });
        if (active) setToken(saved);
      } catch (error) {
        if (!active) return;

        // Only a rejected session should sign the user out. Network errors and
        // 5xx responses are temporary and must not erase a valid token.
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          clearSession();
        } else if (!cached) {
          setToken(saved);
        }
      } finally {
        if (active) {
          setIsLoading(false);
          setIsSessionRestoring(false);
          setSessionRestoreAttempt(0);
        }
      }
    });

    return () => {
      active = false;
    };
  }, [clearSession, loadMe]);

  const applyAuth = useCallback((res: AuthResponse) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    writeCachedProfile(res.user, res.account);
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

  const register = useCallback(
    async (payload: RegisterPayload) => {
      return apiFetch<RegisterResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    []
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    await loadMe(token);
  }, [loadMe, token]);

  const updateProfile = useCallback(
    async (payload: { fullName: string }) => {
      if (!token) return;
      const updated = await apiFetch<AuthProfileResponse>("/api/users/profile", {
        method: "PATCH",
        token,
        body: JSON.stringify(payload),
      });
      setUser(updated.user);
      setAccount(updated.account);
      writeCachedProfile(updated.user, updated.account);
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
        isSessionRestoring,
        sessionRestoreAttempt,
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
