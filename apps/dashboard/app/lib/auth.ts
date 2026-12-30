import { createAuthClient } from "better-auth/react";

const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";

export function clientTimezoneHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timeZone ? { "x-client-timezone": timeZone } : {};
  } catch {
    return {};
  }
}

export const authClient = createAuthClient({
  baseURL: origin,
  basePath: "/api/auth",
  fetchOptions: { headers: clientTimezoneHeader() },
});

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string | null;
}

export const WORKSPACE_STORAGE_KEY = "fastpace.workspaceId";

export function getStoredWorkspaceId(): string | null {
  try {
    return localStorage.getItem(WORKSPACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeWorkspaceId(id: string | null) {
  try {
    if (!id) localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    else localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
  } catch {
    // storage may be unavailable (private mode); ignore
  }
  if (typeof document !== "undefined") {
    // Mirror into a cookie so server loaders can resolve the active workspace.
    if (!id) {
      document.cookie = "fastpace_workspace=; Path=/; Max-Age=0; SameSite=Lax";
    } else {
      document.cookie = `fastpace_workspace=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax`;
    }
  }
}

export function authErrorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  const e = error as { message?: string; error?: { message?: string }; statusText?: string };
  return e.error?.message || e.message || e.statusText || fallback;
}
