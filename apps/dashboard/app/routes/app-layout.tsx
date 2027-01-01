import * as React from "react";
import {
  Link,
  NavLink,
  Outlet,
  redirect,
  useLoaderData,
  useLocation,
  useMatches,
  useNavigate,
  useNavigation,
  useRevalidator,
  type LoaderFunctionArgs,
} from "react-router";
import {
  AlertCircle,
  CalendarClock,
  CircleDashed,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { Logo } from "~/components/Logo";
import { Alert, Avatar, Skeleton } from "~/components/ui";
import { useInterval } from "~/lib/hooks";
import { api, isAbort } from "~/lib/api";
import type { MeResponse, OverviewResponse } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace, WorkspaceProvider } from "~/lib/workspace";
import { cn, formatNumber } from "~/lib/utils";

export async function loader({ request }: LoaderFunctionArgs) {
  const pathname = new URL(request.url).pathname;
  // The overview route loads its own data; other app routes need it for the sidebar shell.
  const needsSidebarOverview = pathname !== "/app" && pathname !== "/app/";

  // `/me` is the shell's lifeline. A transient API/DB failure must not surface
  // as a raw route error, so degrade to a friendly retry screen instead.
  let me: MeResponse;
  try {
    me = await serverApi<MeResponse>(request, "/me");
  } catch (err) {
    if (err instanceof Response) throw err;
    if (err instanceof ServerApiError) {
      if (err.status === 401) {
        const target = pathname + new URL(request.url).search;
        throw redirect(`/login?redirect=${encodeURIComponent(target)}`);
      }
      return { me: null, overview: null, error: err.message } as const;
    }
    throw err;
  }

  const overview = needsSidebarOverview
    ? await serverApi<OverviewResponse>(request, "/overview").catch((err: unknown) => {
        // The sidebar can live without fresh counts; keep the shell usable.
        if (err instanceof ServerApiError) return null;
        if (err instanceof Response) return null;
        throw err;
      })
    : null;

  return { me, overview, error: null as string | null };
}

export function shouldRevalidate() {
  // The shell (user + workspace) stays mounted across app navigation. Child
  // routes load their own data, so re-running this loader would add latency
  // and duplicate requests on every navigation.
  return false;
}

export function meta() {
  return [{ title: "Dashboard — PaceSend" }];
}

export default function AppLayoutRoute() {
  const { me, overview, error } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const location = useLocation();
  const revalidator = useRevalidator();
  const onUnauthorized = React.useCallback(() => {
    const path = location.pathname + location.search;
    navigate(`/login?redirect=${encodeURIComponent(path)}`, { replace: true });
  }, [navigate, location.pathname, location.search]);

  if (!me) return <WorkspaceUnavailable error={error} onRetry={() => revalidator.revalidate()} />;

  return (
    <WorkspaceProvider initialMe={me} onUnauthorized={onUnauthorized}>
      <AppShell initialOverview={overview} />
    </WorkspaceProvider>
  );
}

/** Shown when the dashboard shell couldn't reach the API (e.g. a DB timeout). */
function WorkspaceUnavailable({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const [retrying, setRetrying] = React.useState(false);

  React.useEffect(() => {
    setRetrying(false);
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper px-6">
      <div className="w-full max-w-sm rounded-2xl border border-line-soft bg-surface p-6 shadow-card">
        <div className="flex size-10 items-center justify-center rounded-xl border border-line-soft bg-white/[0.04] text-warn">
          <AlertCircle className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-[18px] font-semibold tracking-[-0.02em] text-ink">
          We couldn&apos;t load your workspace
        </h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
          The connection to PaceSend timed out. Nothing is lost — your messages are safe.
        </p>
        {error ? (
          <p className="mt-3 rounded-lg border border-line-soft bg-white/[0.03] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-ink-mute">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRetrying(true);
              onRetry();
            }}
            disabled={retrying}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold text-paper transition hover:bg-white/90 disabled:opacity-60"
          >
            <RefreshCw className={cn("size-3.5", retrying && "animate-spin")} aria-hidden="true" />
            {retrying ? "Retrying…" : "Try again"}
          </button>
          <Link
            to="/login"
            className="inline-flex h-9 items-center rounded-full px-3 text-[13px] font-medium text-ink-soft transition hover:bg-white/[0.06] hover:text-ink"
          >
            Sign in again
          </Link>
        </div>
      </div>
    </div>
  );
}

const navItemClass = (isActive: boolean) =>
  cn(
    "group flex h-[38px] items-center gap-2.5 rounded-full px-3 text-[14px] font-medium transition",
    isActive
      ? "bg-white/[0.1] text-white"
      : "text-ink-soft hover:bg-white/[0.05] hover:text-white",
  );

function SidebarContent({ onNavigate, initialOverview }: { onNavigate?: () => void; initialOverview?: OverviewResponse | null }) {
  const { me, signOut } = useWorkspace();
  const location = useLocation();
  const matches = useMatches();
  // The overview route loads its own `/overview` data; reuse it here on `/app`
  // so the shell and page don't each fetch the same payload on SSR.
  const overviewMatch = matches.find((match) => match.id === "routes/app-overview");
  const overviewFromMatch =
    (overviewMatch?.loaderData as { overview?: OverviewResponse | null } | undefined)?.overview ?? null;
  const [overview, setOverview] = React.useState<OverviewResponse | null>(() => initialOverview ?? overviewFromMatch);
  const skipOverviewFetch = React.useRef(true);

  React.useEffect(() => {
    if (initialOverview) setOverview(initialOverview);
  }, [initialOverview]);

  React.useEffect(() => {
    if (overviewFromMatch) setOverview(overviewFromMatch);
  }, [overviewFromMatch]);

  React.useEffect(() => {
    if (skipOverviewFetch.current) {
      skipOverviewFetch.current = false;
      return;
    }
    // Navigating to `/app` runs the overview route loader, which already
    // refreshes the shared overview. Other routes only have shell-level data.
    if (overviewFromMatch) {
      setOverview(overviewFromMatch);
      return;
    }
    const controller = new AbortController();
    api<OverviewResponse>("/overview", { signal: controller.signal })
      .then((data) => setOverview(data))
      .catch((err) => {
        if (!isAbort(err)) setOverview(null);
      });
    return () => controller.abort();
    // overviewFromMatch intentionally read for the current navigation only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.activeWorkspaceId, location.pathname]);

  const liveCount = overview?.counts?.connectedAccounts ?? 0;
  const pendingScheduled = me.usage.pendingScheduled;
  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const messagesUsed = me.usage.messagesSent;
  const quotaPct = messagesLimit != null && messagesLimit > 0 ? Math.min(100, Math.round((messagesUsed / messagesLimit) * 100)) : 0;

  const mainLinks = [
    { to: "/app", end: true, label: "Overview", icon: LayoutDashboard },
    { to: "/app/queue", label: "Messages", icon: CalendarClock, badge: pendingScheduled > 0 ? pendingScheduled : null },
    { to: "/app/history", label: "History", icon: History },
    { to: "/app/contacts", label: "Contacts", icon: Users },
    { to: "/app/status", label: "Status", icon: CircleDashed },
  ] as const;

  const manageLinks = [
    { to: "/app/accounts", label: "Numbers", icon: Smartphone },
    { to: "/app/billing", label: "Billing & plan", icon: CreditCard },
    { to: "/app/settings", label: "Settings", icon: Settings },
  ] as const;

  return (
    <div className="flex h-full flex-col bg-paper-deep">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
        <Link
          to="/app"
          onClick={onNavigate}
          aria-label="PaceSend dashboard"
          className="inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
        >
          <Logo />
        </Link>
      </div>

      {/* Primary action button */}
      <div className="px-4 pb-4">
        <Link
          to="/app/schedule"
          prefetch="intent"
          onClick={onNavigate}
          className="flex h-[38px] w-full items-center gap-2 rounded-full bg-white px-3.5 text-[13.5px] font-semibold text-[#0e0e0e] transition hover:bg-white/90"
        >
          <Plus className="size-4 shrink-0" strokeWidth={2.4} />
          <span className="flex-1 text-left">New post</span>
          <span className="font-mono text-[11px] font-medium text-[#0e0e0e]/50">⌘N</span>
        </Link>
      </div>

      {/* Scrollable body */}
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3">
        <nav aria-label="App" className="space-y-0.5">
          {mainLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={"end" in item ? item.end : undefined}
                prefetch="intent"
                onClick={onNavigate}
                className={({ isActive }) => navItemClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {"badge" in item && item.badge ? (
                      <span className="flex min-w-[22px] items-center justify-center rounded-md bg-white px-1.5 py-0.5 font-mono text-[11.5px] font-semibold leading-none tabular text-[#0e0e0e]">
                        {item.badge}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="mx-1 my-4 h-px bg-line-soft" />

        <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-mute">
          Manage
        </div>
        <nav aria-label="Manage" className="space-y-0.5">
          {manageLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                prefetch="intent"
                onClick={onNavigate}
                className={({ isActive }) => navItemClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.to === "/app/accounts" && liveCount > 0 ? (
                      <span className="flex items-center gap-1.5 text-[11.5px] text-ink-mute">
                        <span className="size-1.5 rounded-full bg-[#6b8f78]" aria-hidden="true" />
                        {liveCount} live
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Plan usage */}
      <div className="px-3 pb-2">
        <Link
          to="/app/billing"
          onClick={onNavigate}
          className="block rounded-xl border border-line-soft bg-surface px-3 py-2.5 transition hover:bg-white/[0.04]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12px] font-medium text-ink-soft">{me.plan.name}</span>
            <span className="shrink-0 font-mono text-[11px] tabular text-ink-mute">
              {messagesLimit == null ? "Unlimited" : `${formatNumber(messagesUsed)} / ${formatNumber(messagesLimit)}`}
            </span>
          </div>
          {messagesLimit == null ? null : (
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300",
                  quotaPct >= 90 ? "bg-danger/80" : quotaPct >= 70 ? "bg-warn/80" : "bg-white/45",
                )}
                style={{ width: `${Math.max(2, quotaPct)}%` }}
              />
            </div>
          )}
        </Link>
      </div>

      {/* Footer user profile row */}
      <div className="border-t border-line-soft px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Avatar name={me.user.name || me.user.email} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold leading-tight text-white">{me.user.name}</div>
            <div className="mt-0.5 truncate text-[12px] leading-tight text-ink-mute">{me.workspace.name}</div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            title="Sign out"
            aria-label="Sign out"
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-white"
          >
            <LogOut className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function pageTitleForPath(pathname: string): string {
  if (pathname === "/app" || pathname === "/app/") return "Overview";
  if (pathname.startsWith("/app/schedule")) return "New post";
  if (pathname.startsWith("/app/queue")) return "Messages";
  if (pathname.startsWith("/app/history")) return "History";
  if (pathname.startsWith("/app/contacts")) return "Contacts";
  if (pathname.startsWith("/app/status")) return "Status";
  if (pathname.startsWith("/app/accounts/")) return "Number details";
  if (pathname.startsWith("/app/accounts")) return "WhatsApp numbers";
  if (pathname.startsWith("/app/billing")) return "Billing & plan";
  if (pathname.startsWith("/app/settings")) return "Settings";
  return "Dashboard";
}

function RouteTransitionSkeleton({ pathname }: { pathname: string }) {
  const title = pageTitleForPath(pathname);
  const isOverview = pathname === "/app" || pathname === "/app/";
  const isSchedule = pathname.startsWith("/app/schedule");
  return (
    <div className="space-y-6 animate-fade-in" aria-busy="true" aria-label={`Loading ${title}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">
            Loading
          </div>
          <h1 className="font-display text-[28px] font-bold leading-[1.12] tracking-[-0.035em] text-white sm:text-[32px]">
            {title}
          </h1>
        </div>
        <Skeleton className="h-10 w-36 rounded-full" />
      </div>

      {isOverview ? (
        <>
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="space-y-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-3.5 w-64 max-w-full" />
              </div>
              <Skeleton className="h-8 w-36 rounded-full" />
            </div>
            <Skeleton className="h-[200px] w-full rounded-xl" />
          </div>
          <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
            <Skeleton className="h-[340px] rounded-2xl" />
            <Skeleton className="h-[340px] rounded-2xl" />
          </div>
        </>
      ) : isSchedule ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px]">
          <div className="space-y-5">
            <Skeleton className="h-[220px] rounded-2xl" />
            <Skeleton className="h-[260px] rounded-2xl" />
          </div>
          <Skeleton className="h-[420px] rounded-2xl" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface divide-y divide-line-soft">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-4">
              <Skeleton className="size-10 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48 max-w-[70%]" />
                <Skeleton className="h-3.5 w-72 max-w-[90%]" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type DeliveryAlert = { kind: "message" | "status" | "webhook" | "gateway"; count: number };

function DeliveryAlerts() {
  const [alerts, setAlerts] = React.useState<DeliveryAlert[]>([]);
  const request = React.useRef<AbortController | null>(null);
  const check = React.useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    api<{ alerts: DeliveryAlert[] }>("/overview/alerts", { signal: controller.signal })
      .then(({ alerts }) => { if (!controller.signal.aborted) setAlerts(alerts); })
      .catch(() => { /* Keep the last known warning until the next successful check. */ });
  }, []);
  React.useEffect(() => {
    check();
    return () => request.current?.abort();
  }, [check]);
  useInterval(check, 60_000);
  return alerts.map(({ kind, count }) => (
    <div key={kind} role="status" className="mb-4">
      <Alert
        tone="warn"
        title={kind === "gateway" ? "WhatsApp connection check failed" :
          kind === "webhook" ? "WhatsApp updates are delayed" :
          kind === "status" ? "Status publishing is delayed" : "Message delivery is delayed"}
        action={kind === "webhook" || kind === "gateway" ? undefined : (
          <Link className="font-medium underline" to={kind === "status" ? "/app/status" : "/app/queue"}>
            {kind === "status" ? "View Status" : "Review messages"}
          </Link>
        )}
      >
        {kind === "gateway"
          ? "PaceSend has been unable to check WhatsApp updates for five minutes. Check WhatsApp before resending."
          : kind === "webhook"
            ? `${count} pending ${count === 1 ? "update" : "updates"}. PaceSend will retry automatically. Check WhatsApp before resending.`
            : `${count} overdue by more than five minutes. Check the linked number and messages before resending.`}
      </Alert>
    </div>
  ));
}

function AppShell({ initialOverview }: { initialOverview?: OverviewResponse | null }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const location = useLocation();
  const navigation = useNavigation();
  const { me } = useWorkspace();
  const pendingPath =
    navigation.state === "loading" && navigation.location && navigation.location.pathname !== location.pathname
      ? navigation.location.pathname
      : null;
  const pageTitle = pageTitleForPath(pendingPath ?? location.pathname);
  const fullBleed = location.pathname.startsWith("/app/schedule");

  React.useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  React.useEffect(() => {
    const saved = window.localStorage.getItem("fastpace-theme");
    if (saved === "light" || saved === "dark") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  }, []);

  React.useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="min-h-dvh bg-paper-deep text-white lg:h-dvh lg:overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[288px] bg-paper-deep lg:block">
        <SidebarContent initialOverview={initialOverview} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 border-b border-line-soft bg-paper-deep/95 backdrop-blur-xl pt-safe lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation"
            aria-controls="mobile-navigation"
            aria-expanded={menuOpen}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line-soft bg-surface text-white transition active:scale-95 hover:bg-surface-raised"
          >
            <Menu className="size-4.5" />
          </button>
          <span className="min-w-0 flex-1 truncate text-center font-display text-[16px] font-semibold tracking-[-0.015em] text-white">
            {pageTitle}
          </span>
          <Link
            to="/app/schedule"
            aria-label="New post"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-[#0e0e0e] transition active:scale-95 hover:bg-white/90"
          >
            <Plus className="size-4.5" strokeWidth={2.4} />
          </Link>
        </div>
      </header>

      {/* Mobile drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation" id="mobile-navigation">
          <div className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-xs" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[288px] max-w-[86vw] animate-slide-in border-r border-line-soft bg-paper-deep shadow-pop">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 flex size-9 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/10 hover:text-white"
            >
              <X className="size-4.5" />
            </button>
            <div className="flex h-full flex-col pb-safe pt-safe">
              <SidebarContent onNavigate={() => setMenuOpen(false)} initialOverview={initialOverview} />
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main */}
      <div className="flex min-h-dvh flex-col bg-paper-deep lg:h-dvh lg:min-h-0 lg:overflow-hidden lg:pl-[288px]">
        {/* Desktop minimal opaque top bar */}
        <header className="hidden h-12 shrink-0 items-center justify-between bg-paper-deep px-8 lg:flex">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px]">
            <Link to="/app" className="text-ink-mute transition hover:text-ink-soft">
              {me.workspace.name}
            </Link>
            <span className="text-white/20" aria-hidden="true">/</span>
            <span className="font-medium text-white">{pageTitle}</span>
          </nav>
          <div className="flex items-center gap-3 text-[12px] text-ink-mute">
            <span className="font-mono tabular">{me.workspace.timezone.replace(/_/g, " ")}</span>
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-soft">
              {me.plan.name}
            </span>
          </div>
        </header>

        {/* Curved inset main canvas (scrolls independently so the corner stays curved) */}
        <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden bg-paper lg:overflow-y-auto lg:rounded-tl-2xl lg:border-l lg:border-t lg:border-line-soft">
          <main
            className={cn(
              "flex min-h-0 w-full flex-1 flex-col",
              !fullBleed && "mx-auto max-w-[1200px] px-4 py-5 sm:px-8 sm:py-8 lg:px-10 lg:py-8",
            )}
          >
            {fullBleed ? (
              <div className="shrink-0 px-4 pt-4 empty:hidden sm:px-8">
                <DeliveryAlerts key={me.activeWorkspaceId} />
              </div>
            ) : (
              <DeliveryAlerts key={me.activeWorkspaceId} />
            )}
            {pendingPath ? <RouteTransitionSkeleton pathname={pendingPath} /> : <Outlet />}
          </main>

          {!fullBleed ? (
            <footer className="mx-auto w-full max-w-[1200px] border-t border-line-soft px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[12.5px] text-ink-mute sm:px-8 lg:px-10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {me.workspace.name} · {me.workspace.timezone.replace(/_/g, " ")}
                </span>
                <a href="mailto:hello@pacesend.app" className="transition hover:text-white">
                  Need a hand? hello@pacesend.app
                </a>
              </div>
            </footer>
          ) : null}
        </div>
      </div>
    </div>
  );
}
