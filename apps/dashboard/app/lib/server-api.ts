import { redirect } from "react-router";

export const WORKSPACE_COOKIE = "fastpace_workspace";

/**
 * Internal header used by `workers/app.ts` to attach the Cloudflare runtime
 * (`API` service binding, `API_ORIGIN`) to a single request. The worker puts
 * the runtime into a per-request global map keyed by a random token so the
 * React Router server bundle and the worker can share it without relying on
 * module identity (the server build bundles its own copy of this module).
 */
export const API_RUNTIME_HEADER = "x-fastpace-api-runtime";

export interface ApiBridge {
  fetch(request: Request): Promise<Response>;
}

export interface ApiRuntime {
  API?: ApiBridge;
  API_ORIGIN?: string;
}

declare global {
  // Shared between the worker entry and the bundled server build.
  // eslint-disable-next-line no-var
  var __fastpaceApiRuntimes: Map<string, ApiRuntime> | undefined;
}

export function registerApiRuntime(token: string, runtime: ApiRuntime): void {
  const store = (globalThis.__fastpaceApiRuntimes ??= new Map());
  store.set(token, runtime);
}

export function unregisterApiRuntime(token: string): void {
  globalThis.__fastpaceApiRuntimes?.delete(token);
}

function apiRuntimeFor(request: Request): ApiRuntime | null {
  const token = request.headers.get(API_RUNTIME_HEADER);
  if (!token) return null;
  return globalThis.__fastpaceApiRuntimes?.get(token) ?? null;
}

export class ServerApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ServerApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ServerApiOptions {
  method?: string;
  body?: unknown;
  workspaceId?: string | null;
  headers?: Record<string, string>;
  redirectOnUnauthorized?: boolean;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function getWorkspaceFromRequest(request: Request): string | null {
  return readCookie(request, WORKSPACE_COOKIE);
}

function apiPath(path: string): string {
  return path.startsWith("/api/") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`;
}

interface ApiResult {
  ok: boolean;
  status: number;
  data: unknown;
}

// Loaders in the same render run in parallel and occasionally ask for the same
// resource (for example the layout and a child route both need `/me`). Share
// those in-flight GETs per Request so SSR pays for a single API round-trip.
const requestGetCache = new WeakMap<Request, Map<string, Promise<ApiResult>>>();

function cachedGet(request: Request, key: string, load: () => Promise<ApiResult>): Promise<ApiResult> {
  let cache = requestGetCache.get(request);
  if (!cache) {
    cache = new Map();
    requestGetCache.set(request, cache);
  }
  const existing = cache.get(key);
  if (existing) return existing;
  const promise = load();
  cache.set(key, promise);
  promise.catch(() => {
    if (cache.get(key) === promise) cache.delete(key);
  });
  return promise;
}

async function fetchApi(request: Request, rel: string, init: RequestInit): Promise<ApiResult> {
  let res: Response;
  try {
    const runtime = apiRuntimeFor(request);
    const bridge = runtime?.API;
    if (bridge) {
      res = await bridge.fetch(new Request(new URL(rel, "http://fastpace.internal"), init));
    } else {
      const origin =
        runtime?.API_ORIGIN ||
        (typeof process !== "undefined" ? process.env?.API_ORIGIN : undefined) ||
        "http://127.0.0.1:8787";
      res = await fetch(new URL(rel, origin), init);
    }
  } catch (err) {
    if (err instanceof Response) throw err;
    throw new ServerApiError(
      0,
      "network_error",
      "Can't reach PaceSend right now.",
      err instanceof Error ? err.message : String(err),
    );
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
  return { ok: res.ok, status: res.status, data };
}

/**
 * Calls the PaceSend API from a server loader/action.
 *
 * - In development this goes over HTTP to API_ORIGIN (default :8787).
 * - In Cloudflare Workers it uses the `API` service binding supplied by the
 *   worker entry through the per-request runtime token.
 *
 * Forwards the incoming request's cookies so Better Auth sessions work during
 * SSR. On 401 it redirects to /login unless disabled.
 */
export async function serverApi<T>(
  request: Request,
  path: string,
  options: ServerApiOptions = {},
): Promise<T> {
  const rel = apiPath(path);
  const headers = new Headers();
  headers.set("accept", "application/json");

  for (const name of [
    "cookie",
    "user-agent",
    "accept-language",
    "x-client-timezone",
    "x-fastpace-ip-timezone",
    "cf-ipcountry",
    "cf-connecting-ip",
    "x-forwarded-for",
    "x-forwarded-host",
    "x-forwarded-proto",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has("x-forwarded-proto")) {
    headers.set("x-forwarded-proto", new URL(request.url).protocol.replace(":", ""));
  }
  if (options.headers) {
    for (const [name, value] of Object.entries(options.headers)) headers.set(name, value);
  }

  const workspaceId = options.workspaceId === undefined ? getWorkspaceFromRequest(request) : options.workspaceId;
  if (workspaceId && rel.startsWith("/api/v1")) headers.set("x-workspace-id", workspaceId);

  const method = (options.method ?? (options.body !== undefined ? "POST" : "GET")).toUpperCase();
  const init: RequestInit = {
    method,
    headers,
  };
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    init.body = JSON.stringify(options.body);
  }

  let resultPromise: Promise<ApiResult>;
  if (method === "GET" && options.body === undefined) {
    const headerKey = options.headers
      ? JSON.stringify(Object.entries(options.headers).sort(([a], [b]) => a.localeCompare(b)))
      : "";
    const key = `${rel}\u0000${workspaceId ?? ""}\u0000${headerKey}`;
    resultPromise = cachedGet(request, key, () => fetchApi(request, rel, init));
  } else {
    resultPromise = fetchApi(request, rel, init);
  }

  const result = await resultPromise;
  if (!result.ok) {
    const payload = (result.data && typeof result.data === "object" ? result.data : {}) as {
      error?: string;
      code?: string;
      message?: string;
      details?: unknown;
    };
    const message = payload.error || payload.message || `Request failed (${result.status})`;
    if (result.status === 401 && options.redirectOnUnauthorized !== false) {
      const reqUrl = new URL(request.url);
      throw redirect(`/login?redirect=${encodeURIComponent(reqUrl.pathname + reqUrl.search)}`);
    }
    throw new ServerApiError(result.status, payload.code || `http_${result.status}`, message, payload.details);
  }
  return result.data as T;
}

/** Returns the current user's workspace info or null when not signed in. */
export async function serverLoadMe(request: Request): Promise<import("./types").MeResponse | null> {
  try {
    return await serverApi<import("./types").MeResponse>(request, "/me", { redirectOnUnauthorized: false });
  } catch (err) {
    if (err instanceof ServerApiError && err.status === 401) return null;
    // Auth failures from Better Auth's proxy can also surface as 403/400.
    if (err instanceof ServerApiError && (err.status === 403 || err.status === 400)) return null;
    throw err;
  }
}
