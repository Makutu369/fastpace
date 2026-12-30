import * as React from "react";
import { api, ApiError, errorMessage, isAbort } from "./api";
import { authClient, getStoredWorkspaceId, storeWorkspaceId } from "./auth";
import type { MeResponse } from "./types";

interface WorkspaceContextValue {
  me: MeResponse;
  loading: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  setActiveWorkspace: (id: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = React.useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return ctx;
}

type State =
  | { status: "loading" }
  | { status: "unauthorized" }
  | { status: "error"; message: string }
  | { status: "ready"; me: MeResponse };

export function WorkspaceProvider({
  children,
  initialMe,
  onUnauthorized,
}: {
  children: React.ReactNode;
  initialMe?: MeResponse;
  onUnauthorized?: () => void;
}) {
  const [state, setState] = React.useState<State>(() =>
    initialMe ? { status: "ready", me: initialMe } : { status: "loading" },
  );
  const [refreshing, setRefreshing] = React.useState(false);
  const didInit = React.useRef(false);

  const load = React.useCallback(
    async (mode: "initial" | "refresh" = "refresh", workspaceId?: string | null) => {
      if (mode === "refresh") setRefreshing(true);
      try {
        const me = await api<MeResponse>("/me", { workspaceId: workspaceId === undefined ? undefined : workspaceId });
        if (getStoredWorkspaceId() && getStoredWorkspaceId() !== me.activeWorkspaceId) {
          storeWorkspaceId(me.activeWorkspaceId);
        }
        setState({ status: "ready", me });
      } catch (err) {
        if (isAbort(err)) return;
        if (err instanceof ApiError && err.status === 401) {
          setState({ status: "unauthorized" });
          onUnauthorized?.();
          return;
        }
        if (mode === "initial") setState({ status: "error", message: errorMessage(err, "Couldn't load your workspace.") });
      } finally {
        if (mode === "refresh") setRefreshing(false);
      }
    },
    [onUnauthorized],
  );

  React.useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    if (initialMe) {
      // Keep localStorage and the SSR workspace cookie aligned with the server-resolved workspace.
      storeWorkspaceId(initialMe.activeWorkspaceId);
      return;
    }
    void load("initial");
  }, [initialMe, load]);

  const refresh = React.useCallback(async () => {
    await load("refresh");
  }, [load]);

  const setActiveWorkspace = React.useCallback(
    async (id: string) => {
      storeWorkspaceId(id);
      setState((prev) => {
        if (prev.status !== "ready") return prev;
        const ws = prev.me.workspaces.find((w) => w.id === id);
        if (!ws) return prev;
        return {
          status: "ready",
          me: { ...prev.me, activeWorkspaceId: id, role: ws.role as MeResponse["role"] },
        };
      });
      await load("refresh", id);
    },
    [load],
  );

  const signOut = React.useCallback(async () => {
    try {
      await authClient.signOut();
    } catch {
      // Even if the network call fails, clear local state so the user can sign in again.
    }
    storeWorkspaceId(null);
    window.location.assign("/login");
  }, []);

  if (state.status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="flex flex-col items-center gap-3 text-sm text-ink-mute">
          <span className="size-6 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
          Loading your workspace…
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="w-full max-w-sm rounded-2xl border border-white/[0.05] bg-surface p-6 text-center shadow-card">
          <h1 className="font-display text-2xl font-semibold text-ink">We couldn't load your workspace</h1>
          <p className="mt-2 text-sm text-ink-soft">{state.message}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void load("initial")}
              className="h-10 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-deep"
            >
              Try again
            </button>
            <a href="/login" className="flex h-10 items-center rounded-full border border-line px-4 text-sm font-semibold text-ink hover:bg-paper">
              Sign in
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (state.status === "unauthorized") {
    return null;
  }

  return (
    <WorkspaceContext.Provider
      value={{
        me: state.me,
        loading: false,
        refreshing,
        refresh,
        setActiveWorkspace,
        signOut,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}
