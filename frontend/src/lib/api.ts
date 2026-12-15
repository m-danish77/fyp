export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const AUTH_UNAUTHORIZED_EVENT = "psx-auth-unauthorized";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);

  // GET requests do not need a JSON content type. Omitting it also avoids an
  // unnecessary CORS preflight for cross-origin reads.
  if (rest.body != null && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
  });

  const raw = await response.text();
  let data: unknown = undefined;
  if (raw.trim().length > 0) {
    try {
      data = JSON.parse(raw);
    } catch {
      // Non-JSON responses are only valid for successful empty/plain bodies;
      // surface a useful error instead of throwing a parse exception.
      data = undefined;
    }
  }

  if (!response.ok) {
    const payload =
      data && typeof data === "object"
        ? (data as { error?: string; code?: string })
        : {};
    // An authenticated request rejected with 401 means the stored session is
    // no longer valid (expired token, deactivated account, or deleted user).
    if (
      response.status === 401 &&
      token &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(
        new CustomEvent(AUTH_UNAUTHORIZED_EVENT, { detail: { token } })
      );
    }
    throw new ApiError(
      payload.error ??
        (response.statusText || `Request failed (${response.status})`),
      response.status,
      payload.code
    );
  }

  if (raw.trim().length > 0 && data === undefined) {
    throw new ApiError(
      "Server returned an invalid response.",
      response.status
    );
  }

  return data as T;
}
