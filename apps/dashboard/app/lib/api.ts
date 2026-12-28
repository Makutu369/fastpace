import { clientTimezoneHeader, getStoredWorkspaceId } from "./auth";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type QueryValue = string | number | boolean | null | undefined;

export function buildQuery(params: Record<string, QueryValue>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    sp.set(key, String(value));
  }
  const q = sp.toString();
  return q ? `?${q}` : "";
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  workspaceId?: string | null;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

/**
 * Calls the Fastpace API. Paths starting with "/api/" are used as-is (auth
 * routes); anything else is treated as a relative /api/v1 resource path.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const url = path.startsWith("/api/") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...clientTimezoneHeader(),
    ...options.headers,
  };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const workspaceId = options.workspaceId === undefined ? getStoredWorkspaceId() : options.workspaceId;
  if (workspaceId && url.startsWith("/api/v1")) headers["X-Workspace-Id"] = workspaceId;

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? (body ? "POST" : "GET"),
      headers,
      body,
      credentials: "include",
      signal: options.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError(0, "network_error", "Can't reach Fastpace right now. Check your connection and try again.");
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const payload = (data && typeof data === "object" ? data : {}) as {
      error?: string;
      code?: string;
      message?: string;
      details?: unknown;
    };
    const message =
      payload.error || payload.message || (res.status === 401 ? "Please sign in to continue." : `Request failed (${res.status})`);
    throw new ApiError(res.status, payload.code || `http_${res.status}`, message, payload.details);
  }
  return data as T;
}

export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error) return err.message || fallback;
  if (typeof err === "string") return err;
  return fallback;
}

export function errorCode(err: unknown): string {
  return err instanceof ApiError ? err.code : "";
}

export function isAbort(err: unknown): boolean {
  return (err as Error)?.name === "AbortError";
}
