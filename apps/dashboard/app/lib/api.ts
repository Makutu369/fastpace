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

function apiUrl(path: string): string {
  return path.startsWith("/api/") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`;
}

function requestHeaders(url: string, options: ApiOptions = {}): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...clientTimezoneHeader(),
    ...options.headers,
  };
  const workspaceId = options.workspaceId === undefined ? getStoredWorkspaceId() : options.workspaceId;
  if (workspaceId && url.startsWith("/api/v1")) headers["X-Workspace-Id"] = workspaceId;
  return headers;
}

/**
 * Calls the Fastpace API. Paths starting with "/api/" are used as-is (auth
 * routes); anything else is treated as a relative /api/v1 resource path.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const url = apiUrl(path);
  const headers = requestHeaders(url, options);
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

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

/** Fetches a binary API resource (e.g. status media) with auth and workspace headers. */
export async function apiBlob(path: string, options: { signal?: AbortSignal } = {}): Promise<Blob> {
  const url = apiUrl(path);
  const headers = requestHeaders(url);
  let res: Response;
  try {
    res = await fetch(url, { headers, credentials: "include", signal: options.signal });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError(0, "network_error", "Can't reach Fastpace right now. Check your connection and try again.");
  }
  if (!res.ok) {
    throw new ApiError(res.status, `http_${res.status}`, `Couldn't load this file (${res.status}).`);
  }
  return res.blob();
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
