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
  type LoaderFunctionArgs,
} from "react-router";
import {
  AlertCircle, Bell, CalendarClock, ChevronRight, CircleDashed, CreditCard, Globe2,
  History, LayoutDashboard, LogOut, Menu, Moon, Plus, RefreshCw, Search, Settings,
  Smartphone, Sun, Users, X,
} from "lucide-react";
import { Logo } from "~/components/Logo";
import { UsageMeter } from "~/components/app-bits";
import { Avatar, Button, buttonClasses, Input, Modal } from "~/components/ui";
import { api, isAbort } from "~/lib/api";
import { applyTheme, useTheme } from "~/lib/theme";
import { displayPhone } from "~/lib/format";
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
  return [{ title: "Dashboard — Fastpace" }];
}

export default function AppLayoutRoute() {
  const { me, overview, error } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const location = useLocation();
  const onUnauthorized = React.useCallback(() => {
    const path = location.pathname + location.search;
    navigate(`/login?redirect=${encodeURIComponent(path)}`, { replace: true });
  }, [navigate, location.pathname, location.search]);

  if (!me) return <WorkspaceUnavailable error={error} onRetry={() => window.location.reload()} />;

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
        <div className="flex size-10 items-center justify-center rounded-xl border border-line-soft bg-brand-soft text-warn">
          <AlertCircle className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-[18px] font-semibold tracking-[-0.02em] text-ink">
          We couldn&apos;t load your workspace
        </h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
          The connection to Fastpace timed out. Nothing is lost — your queue and messages are safe.
        </p>
        {error ? (
          <p className="mt-3 rounded-lg border border-line-soft bg-ink/[0.04] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-ink-mute">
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
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white transition hover:bg-brand-deep disabled:opacity-60"
          >
            <RefreshCw className={cn("size-3.5", retrying && "animate-spin")} aria-hidden="true" />
            {retrying ? "Retrying…" : "Try again"}
          </button>
          <Link
            to="/login"
            className="inline-flex h-9 items-center rounded-full px-3 text-[13px] font-medium text-ink-soft transition hover:bg-ink/[0.06] hover:text-ink"
          >
            Sign in again
          </Link>
        </div>
      </div>
    </div>
  );
}

const navigation = [
  { title: "Messaging", links: [
    { to: "/app", label: "Overview", icon: LayoutDashboard },
    { to: "/app/queue", label: "Queue", icon: CalendarClock },
    { to: "/app/history", label: "History", icon: History },
    { to: "/app/status", label: "WhatsApp Status", icon: CircleDashed },
    { to: "/app/contacts", label: "Contacts", icon: Users },
  ] },
  { title: "Workspace", links: [
    { to: "/app/accounts", label: "Numbers", icon: Smartphone },
    { to: "/app/billing", label: "Billing", icon: CreditCard },
    { to: "/app/settings", label: "Settings", icon: Settings },
  ] },
];
const pages = navigation.flatMap((group) => group.links);

function Sidebar({ overview, close }: { overview: OverviewResponse | null; close?: () => void }) {
  const { me, signOut } = useWorkspace();
  const counts = overview?.counts;
  const used = overview?.usage.messagesSent ?? me.usage.messagesSent;
  const limit = me.plan.limits.maxMessagesPerMonth;

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Link to="/app" aria-label="Fastpace overview" onClick={close}><Logo /></Link>
        {close && <Button variant="ghost" size="icon" aria-label="Close navigation" onClick={close}><X className="size-5" /></Button>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 py-4">
        <Link to="/app/schedule" prefetch="intent" onClick={close} className={buttonClasses({ className: "mb-6 h-11 shrink-0" })}>
          <Plus className="size-4.5" /> New message
        </Link>
        {navigation.map(({ title, links }) => (
          <nav key={title} aria-label={title} className="mb-6 space-y-1">
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-mute">{title}</p>
            {links.map(({ label, icon: Icon, to }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/app"}
                prefetch="intent"
                onClick={close}
                className={({ isActive }) => cn(
                  "flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm font-medium transition",
                  isActive ? "bg-brand-soft font-semibold text-brand-bright" : "text-ink-soft hover:bg-paper-deep hover:text-ink",
                )}
              >
                <Icon className="size-[18px]" strokeWidth={1.8} />
                {label}
                {to === "/app/queue" && (
                  <span className="ml-auto rounded-md bg-surface-raised px-1.5 text-xs leading-5 tabular">
                    {formatNumber(counts?.upcoming ?? me.usage.pendingScheduled)}
                  </span>
                )}
                {to === "/app/accounts" && counts && counts.accounts > 0 && (
                  <span className={cn("ml-auto size-2 rounded-full", counts.connectedAccounts === counts.accounts ? "bg-lime" : "bg-warn")}
                    title={counts.connectedAccounts + " of " + counts.accounts + " connected"} />
                )}
              </NavLink>
            ))}
          </nav>
        ))}
        <Link to="/app/billing" onClick={close} className="mt-auto block rounded-xl border border-line-soft bg-paper p-3.5 transition hover:border-brand-bright/40">
          <div className="flex items-center justify-between text-[13px] font-semibold">
            {me.plan.name} plan <ChevronRight className="size-4 text-ink-mute" />
          </div>
          <UsageMeter className="mt-3" used={used} limit={limit} showLabel={false} />
          <p className="mt-2 text-xs text-ink-mute tabular">{formatNumber(used)} of {formatNumber(limit)} messages</p>
        </Link>
      </div>
      <div className="flex items-center gap-2 border-t border-line-soft px-4 py-4">
        <Link to="/app/settings" onClick={close} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg">
          <Avatar name={me.user.name || me.user.email} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{me.user.name || me.user.email}</div>
            <div className="truncate text-xs text-ink-mute">{me.workspace.name}</div>
          </div>
        </Link>
        <Button variant="ghost" size="icon-sm" onClick={() => void signOut()} aria-label="Sign out" title="Sign out">
          <LogOut className="size-4.5" />
        </Button>
      </div>
    </div>
  );
}

function JumpMenu({ overview, close }: { overview: OverviewResponse | null; close: () => void }) {
  const [query, setQuery] = React.useState("");
  const navigate = useNavigate();
  const entries = [
    { to: "/app/schedule", label: "New message", icon: Plus },
    ...pages,
    { to: "/app/queue?tab=attention", label: "Needs attention", icon: Bell },
    ...(overview?.accounts ?? []).map((a) => ({ to: "/app/accounts/" + a.id, label: a.label, icon: Smartphone })),
    ...(overview?.upcoming.items ?? []).slice(0, 3).map((item) => ({
      to: "/app/queue?tab=all&highlight=" + item.id,
      label: "Queued · " + (item.contactName || displayPhone(item.toPhone)),
      icon: CalendarClock,
    })),
  ].filter(({ label }) => label.toLowerCase().includes(query.toLowerCase().trim()));
  return (
    <Modal open onClose={close} title="Jump to">
      <form onSubmit={(e) => {
        e.preventDefault();
        if (entries[0]) {
          navigate(entries[0].to);
          close();
        }
      }}>
        <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pages, numbers and upcoming messages" aria-label="Search destinations" />
      </form>
      <div className="mt-3 max-h-[45dvh] space-y-1 overflow-y-auto">
        {entries.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} onClick={close} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-offset-[-2px] first:bg-brand-soft hover:bg-paper-deep">
            <Icon className="size-4 shrink-0 text-brand-bright" /><span className="truncate">{label}</span>
          </Link>
        ))}
        {!entries.length && <p className="px-3 py-5 text-sm text-ink-mute">No destinations match your search.</p>}
      </div>
    </Modal>
  );
}

function AppShell({ initialOverview }: { initialOverview: OverviewResponse | null }) {
  const { me } = useWorkspace();
  const location = useLocation();
  const navigationState = useNavigation();
  const matches = useMatches();
  const match = matches.find((m) => m.id === "routes/app-overview");
  const fromRoute = (match?.loaderData as { overview?: OverviewResponse | null } | undefined)?.overview;
  const [overview, setOverview] = React.useState<OverviewResponse | null>(fromRoute ?? initialOverview);
  const firstPath = React.useRef(location.pathname);
  const [search, setSearch] = React.useState(false);
  const dialog = React.useRef<HTMLDialogElement>(null);
  const theme = useTheme();
  const nextTheme = theme === "light" ? "dark" : "light";
  const pageTitle = location.pathname.startsWith("/app/accounts/") ? "Number details"
    : pages.find((p) => p.to === location.pathname.replace(/\/$/, ""))?.label ?? "New message";
  const attention = (overview?.counts.failed ?? 0) + (overview?.counts.unknown ?? 0);

  React.useEffect(() => {
    if (fromRoute) setOverview(fromRoute);
    const first = firstPath.current === location.pathname;
    firstPath.current = "";
    if (match || (first && initialOverview)) return;
    const controller = new AbortController();
    api<OverviewResponse>("/overview", { signal: controller.signal })
      .then((data) => setOverview(data))
      .catch((err) => { if (!isAbort(err)) setOverview(null); });
    return () => controller.abort();
  }, [me.activeWorkspaceId, location.pathname, fromRoute, initialOverview, match?.id]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector('[role="dialog"],dialog[open]')) {
        e.preventDefault();
        setSearch(true);
      }
    };
    const wide = window.matchMedia("(min-width: 64rem)");
    const closeDrawer = () => dialog.current?.close();
    wide.addEventListener("change", closeDrawer);
    document.addEventListener("keydown", onKey);
    return () => {
      wide.removeEventListener("change", closeDrawer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <a href="#content" className="sr-only z-50 rounded-md bg-surface p-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] border-r border-line-soft lg:block">
        <Sidebar overview={overview} />
      </aside>
      <dialog
        ref={dialog}
        aria-label="Navigation"
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
        className="m-0 h-dvh max-h-none w-72 max-w-[90vw] bg-surface shadow-pop"
      >
        <Sidebar overview={overview} close={() => dialog.current?.close()} />
      </dialog>
      {search && <JumpMenu overview={overview} close={() => setSearch(false)} />}
      <div className="flex min-h-dvh flex-col lg:pl-[244px]">
        <header className="sticky top-0 z-20 border-b border-line-soft bg-surface/95 backdrop-blur-lg">
          <div className="mx-auto flex h-15 max-w-[1392px] items-center gap-2 px-3 sm:h-16 sm:gap-4 sm:px-7 xl:px-10">
            <Button variant="ghost" size="icon" aria-label="Open navigation" onClick={() => dialog.current?.showModal()} className="shrink-0 lg:hidden">
              <Menu className="size-5" />
            </Button>
            <Link to="/app" aria-label="Fastpace overview" className="flex sm:hidden"><Logo showWord={false} /></Link>
            <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-sm sm:flex">
              <Link to="/app" className="truncate text-ink-mute hover:text-ink">{me.workspace.name}</Link>
              <ChevronRight className="size-3.5 shrink-0 text-ink-mute" />
              <span className="shrink-0 font-medium">{pageTitle}</span>
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
              <button type="button" onClick={() => setSearch(true)} aria-label="Jump to page" aria-keyshortcuts="Control+k Meta+k"
                className="flex h-10 items-center gap-2 rounded-xl px-2.5 text-sm text-ink-mute transition hover:bg-paper-deep xl:mr-3 xl:h-9 xl:w-52 xl:border xl:border-line-soft xl:bg-paper">
                <Search className="size-[18px]" />
                <span className="hidden xl:block">Jump to…</span>
                <kbd className="ml-auto hidden rounded border border-line bg-surface px-1 text-[11px] xl:block">Ctrl K</kbd>
              </button>
              <Button variant="ghost" size="icon" aria-label={"Use " + nextTheme + " mode"} title={"Use " + nextTheme + " mode"} onClick={() => applyTheme(nextTheme)}>
                {theme === "light" ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
              </Button>
              <Link to={attention ? "/app/queue?tab=attention" : "/app/queue"} aria-label={attention ? attention + " messages need attention" : "Open queue"}
                title={attention ? "Review messages" : "Open queue"} className={buttonClasses({ size: "icon", variant: "ghost", className: "relative" })}>
                <Bell className="size-[18px]" />
                {attention > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-danger ring-2 ring-surface" />}
              </Link>
              <Link to="/app/schedule" aria-label="New message" className={buttonClasses({ size: "icon-sm", className: "ml-1 lg:hidden" })}>
                <Plus className="size-5" />
              </Link>
            </div>
          </div>
          {navigationState.state !== "idle" && <div role="progressbar" aria-label="Loading page" className="absolute inset-x-0 bottom-0 h-0.5 animate-pulse bg-brand-bright" />}
        </header>
        <main id="content" tabIndex={-1} className="mx-auto w-full max-w-[1392px] flex-1 px-4 py-6 outline-none sm:px-7 sm:py-8 xl:px-10">
          <Outlet context={setOverview} />
        </main>
        <footer className="mx-auto flex w-full max-w-[1392px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-ink-mute sm:px-7 xl:px-10">
          <span className="inline-flex items-center gap-1.5"><Globe2 className="size-3.5" />{me.workspace.timezone.replace(/_/g, " ")}</span>
          <a href="mailto:hello@fastpace.app" className="hover:text-brand-bright">Contact support</a>
        </footer>
      </div>
    </div>
  );
}
