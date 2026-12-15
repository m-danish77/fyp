"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AUTH_UNAUTHORIZED_EVENT,
  ApiError,
  apiFetch,
} from "@/lib/api";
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
  try {
    localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ user, account } satisfies CachedProfile)
    );
  } catch {
    // Storage can be unavailable in private modes or when quota is exhausted.
  }
}

function removeStoredSession(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage failures during logout.
  }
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

  // The token whose profile state is currently allowed to be applied. Requests
  // started for an older token (after logout or a different login) must not
  // overwrite the new session.
  const sessionTokenRef = useRef<string | null>(null);
  const profileRequestIdRef = useRef(0);
  const requestAbortRef = useRef<AbortController | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryResolveRef = useRef<(() => void) | null>(null);

  const cancelPendingRetry = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (retryResolveRef.current) {
      const resolve = retryResolveRef.current;
      retryResolveRef.current = null;
      resolve();
    }
  }, []);

  const abortInFlightRequest = useCallback(() => {
    if (requestAbortRef.current) {
      requestAbortRef.current.abort();
      requestAbortRef.current = null;
    }
    cancelPendingRetry();
  }, [cancelPendingRetry]);

  const clearSession = useCallback(() => {
    sessionTokenRef.current = null;
    profileRequestIdRef.current += 1;
    abortInFlightRequest();
    removeStoredSession();
    setToken(null);
    setUser(null);
    setAccount(null);
    setIsSessionRestoring(false);
    setSessionRestoreAttempt(0);
  }, [abortInFlightRequest]);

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
      const requestId = ++profileRequestIdRef.current;
      abortInFlightRequest();

      const controller = new AbortController();
      requestAbortRef.current = controller;
      const isCurrentRequest = () =>
        requestId === profileRequestIdRef.current &&
        sessionTokenRef.current === activeToken &&
        !controller.signal.aborted;

      let lastError: unknown;

      try {
        for (
          let attempt = 0;
          attempt < PROFILE_REQUEST_ATTEMPTS;
          attempt++
        ) {
          try {
            const profile = await apiFetch<AuthProfileResponse>(
              "/api/auth/me",
              {
                token: activeToken,
                signal: controller.signal,
              }
            );
            if (!isCurrentRequest()) return;

            setUser(profile.user);
            setAccount(profile.account);
            writeCachedProfile(profile.user, profile.account);
            return;
          } catch (error) {
            lastError = error;
            if (!isCurrentRequest()) return;

            const isTransient =
              !(error instanceof ApiError) || error.status >= 500;

            if (!isTransient || attempt === PROFILE_REQUEST_ATTEMPTS - 1) {
              throw error;
            }

            onRetry?.(attempt + 1);
            await new Promise<void>((resolve) => {
              retryResolveRef.current = resolve;
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null;
                retryResolveRef.current = null;
                resolve();
              }, 1500 * (attempt + 1));
            });
            if (!isCurrentRequest()) return;
          }
        }

        throw lastError;
      } finally {
        if (requestAbortRef.current === controller) {
          requestAbortRef.current = null;
        }
      }
    },
    [abortInFlightRequest]
  );

  useEffect(() => {
    let active = true;

    Promise.resolve().then(async () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(TOKEN_STORAGE_KEY);
      } catch {
        saved = null;
      }

      if (!active) return;

      if (!saved) {
        setIsLoading(false);
        return;
      }

      sessionTokenRef.current = saved;
      setIsSessionRestoring(true);
      setSessionRestoreAttempt(0);

      // Show the last known profile immediately, then validate it in the
      // background. This keeps the app usable while a cold backend wakes up.
      const cached = readCachedProfile();
      if (cached) {
        setUser(cached.user);
        setAccount(cached.account);
        setToken(saved);
        setIsLoading(false);
      }

      try {
        await loadMe(saved, (attempt) => {
          if (active) setSessionRestoreAttempt(attempt);
        });
        if (active && sessionTokenRef.current === saved) setToken(saved);
      } catch (error) {
        if (!active || sessionTokenRef.current !== saved) return;

        // Only a rejected session should sign the user out. Network errors and
        // 5xx responses are temporary and must not erase a valid token.
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          clearSession();
        } else if (!cached) {
          // Never leave a token in state without its matching user profile.
          // The saved token stays in storage so a later visit can retry.
          sessionTokenRef.current = null;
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

  useEffect(() => {
    return () => {
      profileRequestIdRef.current += 1;
      abortInFlightRequest();
    };
  }, [abortInFlightRequest]);

  useEffect(() => {
    const handleUnauthorized = (event: Event) => {
      const unauthorizedToken = (
        event as CustomEvent<{ token?: string }>
      ).detail?.token;
      if (unauthorizedToken && sessionTokenRef.current === unauthorizedToken) {
        clearSession();
      }
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [clearSession]);

  const applyAuth = useCallback(
    (res: AuthResponse) => {
      // Cancel any in-flight restore/refresh for a previous token before
      // publishing the new session.
      sessionTokenRef.current = res.token;
      profileRequestIdRef.current += 1;
      abortInFlightRequest();
      try {
        localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
      } catch {
        // The in-memory session still works if storage is unavailable.
      }
      writeCachedProfile(res.user, res.account);
      setToken(res.token);
      setUser(res.user);
      setAccount(res.account);
      setIsLoading(false);
      setIsSessionRestoring(false);
      setSessionRestoreAttempt(0);
    },
    [abortInFlightRequest]
  );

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
    try {
      await loadMe(token);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        if (sessionTokenRef.current === token) clearSession();
        return;
      }
      throw error;
    }
  }, [clearSession, loadMe, token]);

  const updateProfile = useCallback(
    async (payload: { fullName: string }) => {
      if (!token) {
        throw new Error("You must be signed in to update your profile.");
      }
      try {
        const updated = await apiFetch<AuthProfileResponse>(
          "/api/users/profile",
          {
            method: "PATCH",
            token,
            body: JSON.stringify(payload),
          }
        );
        if (sessionTokenRef.current !== token) return;
        setUser(updated.user);
        setAccount(updated.account);
        writeCachedProfile(updated.user, updated.account);
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          if (sessionTokenRef.current === token) clearSession();
        }
        throw error;
      }
    },
    [clearSession, token]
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
