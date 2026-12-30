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
  Bell,
  CalendarClock,
  ChevronDown,
  CircleDashed,
  ChevronsUpDown,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { Logo } from "~/components/Logo";
import { Alert, Avatar, Skeleton } from "~/components/ui";
import { useInterval } from "~/lib/hooks";
import { api, isAbort } from "~/lib/api";
import { zonedParts } from "~/lib/datetime";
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
          The connection to Fastpace timed out. Nothing is lost — your queue and messages are safe.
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

type SidebarTab = "schedule" | "numbers" | "account";

function tabForPath(pathname: string): SidebarTab {
  if (pathname.startsWith("/app/accounts")) return "numbers";
  if (pathname.startsWith("/app/billing") || pathname.startsWith("/app/settings")) return "account";
  return "schedule";
}

const navItemClass = (isActive: boolean) =>
  cn(
    "group flex h-[38px] items-center gap-2.5 rounded-full px-3 text-[14px] font-medium transition",
    isActive
      ? "bg-white/[0.1] text-white"
      : "text-ink-soft hover:bg-white/[0.05] hover:text-white",
  );

function formatClockTime(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  const p = zonedParts(d, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

function SidebarContent({ onNavigate, initialOverview }: { onNavigate?: () => void; initialOverview?: OverviewResponse | null }) {
  const { me, signOut } = useWorkspace();
  const location = useLocation();
  const matches = useMatches();
  // The overview route loads its own `/overview` data; reuse it here on `/app`
  // so the shell and page don't each fetch the same payload on SSR.
  const overviewMatch = matches.find((match) => match.id === "routes/app-overview");
  const overviewFromMatch =
    (overviewMatch?.loaderData as { overview?: OverviewResponse | null } | undefined)?.overview ?? null;
  const [tab, setTab] = React.useState<SidebarTab>(() => tabForPath(location.pathname));
  const [senderOpen, setSenderOpen] = React.useState(true);
  const [overview, setOverview] = React.useState<OverviewResponse | null>(() => initialOverview ?? overviewFromMatch);
  const [accountIndex, setAccountIndex] = React.useState(0);
  const skipOverviewFetch = React.useRef(true);

  React.useEffect(() => {
    setTab(tabForPath(location.pathname));
  }, [location.pathname]);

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

  const counts = overview?.counts;
  const accounts = overview?.accounts ?? [];
  const selectedAccount = accounts.length > 0 ? accounts[accountIndex % accounts.length] : null;
  const upcomingItems = (overview?.upcoming?.items ?? []).slice(0, 3);

  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const messagesUsed = me.usage.messagesSent;
  const quotaPct = messagesLimit > 0 ? Math.min(100, Math.round((messagesUsed / messagesLimit) * 100)) : 0;
  const accountTotal = accounts.length || me.usage.accounts;
  const liveCount = counts?.connectedAccounts ?? 0;
  const connectedLabel =
    liveCount === 0
      ? accountTotal > 0
        ? "No number connected"
        : "Add a WhatsApp number"
      : liveCount === accountTotal
        ? `${liveCount} number${liveCount === 1 ? "" : "s"} connected`
        : `${liveCount} of ${accountTotal} connected`;

  const scheduledCount = counts?.scheduled ?? me.usage.pendingScheduled;
  const processingCount = counts?.processing ?? 0;
  const sentCount = counts?.sentThisMonth ?? me.usage.messagesSent;
  const deliveredCount = counts?.delivered ?? 0;
  const failedCount = counts?.failed ?? 0;
  const pausedCount = counts?.paused ?? 0;
  const needsAttention = failedCount + pausedCount;

  const pipeline = [
    { key: "scheduled", label: "Scheduled", count: scheduledCount, dot: "bg-white", bar: "bg-white", to: "/app/queue?status=scheduled" },
    { key: "processing", label: "Sending", count: processingCount, dot: "bg-white/55", bar: "bg-white/55", to: "/app/queue?status=processing" },
    { key: "sent", label: "Sent", count: sentCount, dot: "bg-white/30", bar: "bg-white/30", to: "/app/history" },
    { key: "delivered", label: "Delivered", count: deliveredCount, dot: "bg-[#6b8f78]", bar: "bg-[#6b8f78]", to: "/app/history" },
  ];
  const pipelineTotal = pipeline.reduce((sum, s) => sum + s.count, 0);

  const todayDay = React.useMemo(() => {
    try {
      return zonedParts(new Date(), me.workspace.timezone).day;
    } catch {
      return new Date().getDate();
    }
  }, [me.workspace.timezone]);

  const attentionHref = failedCount > 0 ? "/app/queue?status=failed" : "/app/queue?status=paused";

  return (
    <div className="flex h-full flex-col bg-paper-deep">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
        <Link
          to="/app"
          onClick={onNavigate}
          aria-label="Fastpace dashboard"
          className="inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
        >
          <Logo />
        </Link>
        <div className="flex items-center gap-1.5">
          <Link
            to={needsAttention > 0 ? attentionHref : "/app/queue"}
            onClick={onNavigate}
            title={needsAttention > 0 ? `${needsAttention} message(s) need attention` : "Message queue"}
            aria-label={needsAttention > 0 ? `${needsAttention} messages need attention` : "Message queue"}
            className="relative flex size-8 items-center justify-center rounded-full text-ink-soft transition hover:bg-white/[0.07] hover:text-white"
          >
            <Bell className="size-4" />
            {needsAttention > 0 ? (
              <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-white ring-2 ring-paper-deep" />
            ) : null}
          </Link>
          <Link
            to="/app/schedule"
            onClick={onNavigate}
            title="New message"
            aria-label="New message"
            className="flex size-8 items-center justify-center rounded-full border border-line bg-surface text-white transition hover:border-white/20 hover:bg-surface-raised"
          >
            <Plus className="size-4" strokeWidth={2.2} />
          </Link>
        </div>
      </div>

      {/* Primary action button (Quire-style) */}
      <div className="px-4 pb-3">
        <Link
          to="/app/schedule"
          prefetch="intent"
          onClick={onNavigate}
          className="flex h-[38px] w-full items-center gap-2 rounded-full bg-white px-3.5 text-[13.5px] font-semibold text-[#0e0e0e] transition hover:bg-white/90"
        >
          <Plus className="size-4 shrink-0" strokeWidth={2.4} />
          <span className="flex-1 text-left">New message</span>
          <span className="font-mono text-[11px] font-medium text-[#0e0e0e]/50">⌘N</span>
        </Link>
      </div>

      {/* 3-tab segmented switcher */}
      <div className="px-4 pb-3">
        <div className="grid grid-cols-3 gap-0.5 rounded-full bg-white/[0.06] p-1" role="tablist" aria-label="Sidebar sections">
          {(
            [
              { id: "schedule", label: "Schedule" },
              { id: "numbers", label: "Numbers" },
              { id: "account", label: "Account" },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  "rounded-full py-1.5 text-[12.5px] font-medium transition",
                  active
                    ? "bg-surface-raised text-white shadow-xs ring-1 ring-white/[0.08]"
                    : "text-ink-mute hover:text-ink-soft",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable body */}
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3">
        {/* Primary nav for active tab */}
        <nav aria-label="App" className="space-y-0.5">
          {tab === "schedule" ? (
            <>
              <NavLink to="/app" end prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <LayoutDashboard className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Overview</span>
                  </>
                )}
              </NavLink>
              <NavLink to="/app/queue" prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <CalendarClock className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Queue</span>
                    {me.usage.pendingScheduled > 0 ? (
                      <span className="flex min-w-[22px] items-center justify-center rounded-md bg-white px-1.5 py-0.5 font-mono text-[11.5px] font-semibold leading-none tabular text-[#0e0e0e]">
                        {me.usage.pendingScheduled}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
              <NavLink to="/app/history" prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <History className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">History</span>
                    {sentCount > 0 ? (
                      <span className="font-mono text-[12px] tabular text-ink-mute">{formatNumber(sentCount)}</span>
                    ) : null}
                  </>
                )}
              </NavLink>
              <NavLink to="/app/contacts" prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <Users className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Contacts</span>
                    {me.usage.contacts > 0 ? (
                      <span className="font-mono text-[12px] tabular text-ink-mute">{formatNumber(me.usage.contacts)}</span>
                    ) : null}
                  </>
                )}
              </NavLink>
              <NavLink to="/app/status" prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <CircleDashed className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Status</span>
                  </>
                )}
              </NavLink>
            </>
          ) : null}

          {tab === "numbers" ? (
            <>
              <NavLink to="/app/accounts" end prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <Smartphone className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">All numbers</span>
                    {accounts.length > 0 ? (
                      <span className="flex min-w-[22px] items-center justify-center rounded-md bg-white px-1.5 py-0.5 font-mono text-[11.5px] font-semibold leading-none tabular text-[#0e0e0e]">
                        {accounts.length}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
              {accounts.slice(0, 4).map((acc) => {
                const connected = acc.status === "connected";
                const pairing = acc.status === "pairing";
                return (
                  <NavLink
                    key={acc.id}
                    to={`/app/accounts/${acc.id}`}
                    onClick={onNavigate}
                    className={({ isActive }) => navItemClass(isActive)}
                  >
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        connected ? "bg-[#6b8f78]" : pairing ? "bg-white/60" : "bg-white/25",
                      )}
                    />
                    <span className="flex-1 truncate">{acc.label}</span>
                    <span className="text-[11.5px] text-ink-mute">
                      {connected ? "Live" : pairing ? "Pairing" : "Off"}
                    </span>
                  </NavLink>
                );
              })}
              <Link
                to="/app/accounts"
                onClick={onNavigate}
                className="flex h-[36px] items-center gap-2.5 rounded-full px-3 text-[13px] font-medium text-ink-soft transition hover:bg-white/[0.05] hover:text-white"
              >
                <Plus className="size-3.5" />
                <span>Connect number</span>
              </Link>
            </>
          ) : null}

          {tab === "account" ? (
            <>
              <NavLink to="/app/billing" prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <CreditCard className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Billing & plan</span>
                    <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[11px] font-medium text-ink-soft">
                      {me.plan.name}
                    </span>
                  </>
                )}
              </NavLink>
              <NavLink to="/app/settings" prefetch="intent" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <Settings className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Settings</span>
                  </>
                )}
              </NavLink>
              <div className="mt-2 rounded-xl border border-white/[0.06] bg-surface p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-white">Monthly messages</span>
                  <span className="font-mono text-[11.5px] tabular text-ink-mute">
                    {formatNumber(messagesUsed)} / {formatNumber(messagesLimit)}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-white/80 transition-all"
                    style={{ width: `${Math.max(quotaPct, messagesUsed > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>
            </>
          ) : null}
        </nav>

        {/* Divider */}
        <div className="mx-1 my-4 h-px bg-line-soft" />

        {/* Active sender header / pipeline breakdown */}
        <div className="px-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSenderOpen((open) => !open)}
              aria-expanded={senderOpen}
              aria-controls="sender-details"
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full px-2 py-1.5 text-left transition hover:bg-white/[0.04]"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface">
                <MessageCircle
                  className={cn(
                    "size-3.5",
                    selectedAccount?.status === "connected" ? "text-[#6b8f78]" : "text-ink-soft",
                  )}
                />
              </span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-white">
                {selectedAccount ? selectedAccount.label : me.workspace.name}
              </span>
              <ChevronDown
                className={cn(
                  "size-3.5 shrink-0 text-ink-mute transition-transform duration-200 ease-out motion-reduce:transition-none",
                  senderOpen ? "rotate-180" : "rotate-0",
                )}
                aria-hidden="true"
              />
            </button>
            {accounts.length > 1 ? (
              <button
                type="button"
                onClick={() => setAccountIndex((i) => (i + 1) % accounts.length)}
                title="Switch WhatsApp number"
                aria-label="Switch WhatsApp number"
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.06] hover:text-white"
              >
                <ChevronsUpDown className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        <div
          id="sender-details"
          aria-hidden={!senderOpen}
          inert={senderOpen ? undefined : true}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
            senderOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="px-1">
              {/* Segmented horizontal pipeline bar */}
              <div className="mt-2.5 flex h-1.5 w-full gap-1 overflow-hidden px-2" aria-hidden="true">
                {pipelineTotal > 0 ? (
                  pipeline.map((seg) =>
                    seg.count > 0 ? (
                      <div
                        key={seg.key}
                        className={cn("h-full rounded-full transition-all", seg.bar)}
                        style={{ flex: seg.count }}
                      />
                    ) : null,
                  )
                ) : (
                  <div className="h-full w-full rounded-full bg-white/[0.08]" />
                )}
              </div>

              {/* 4 dot status rows with subtle tree connector (Quire-style) */}
              <div className="relative ml-5 mt-2 space-y-0.5 border-l border-line-soft pl-3">
                {pipeline.map((seg) => (
                  <Link
                    key={seg.key}
                    to={seg.to}
                    onClick={onNavigate}
                    className="relative flex h-[30px] items-center gap-2.5 rounded-full px-2 text-[13px] transition hover:bg-white/[0.04]"
                  >
                    <span className="absolute -left-3 top-1/2 h-px w-2.5 bg-line-soft" aria-hidden="true" />
                    <span className={cn("size-1.5 shrink-0 rounded-full", seg.dot)} />
                    <span className="flex-1 truncate text-ink-soft">{seg.label}</span>
                    <span className="font-mono text-[12px] tabular text-ink-mute">{formatNumber(seg.count)}</span>
                  </Link>
                ))}
              </div>
            </div>

            {/* Upcoming / Today section */}
            <div className="mt-5 px-2">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-mute">
                  Upcoming
                </span>
                <Link
                  to="/app/queue"
                  onClick={onNavigate}
                  className="text-[11.5px] font-medium text-ink-mute transition hover:text-ink-soft"
                >
                  {todayDay ? `Today ${todayDay}` : "Today"}
                </Link>
              </div>

              {upcomingItems.length > 0 ? (
                <div className="space-y-2.5">
                  {upcomingItems.map((item) => {
                    const name = item.contactName || displayPhone(item.toPhone);
                    const preview = item.body?.trim() || (item.mediaKind ? `${item.mediaKind} message` : "Scheduled message");
                    return (
                      <Link
                        key={item.id}
                        to={`/app/queue?tab=all&highlight=${item.id}`}
                        onClick={onNavigate}
                        title={`${name} · ${preview}`}
                        className="group flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-white/[0.05]"
                      >
                        <Avatar name={name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-semibold leading-tight text-white">{name}</div>
                          <div className="mt-0.5 truncate text-[12px] leading-tight text-ink-mute">{preview}</div>
                        </div>
                        <span className="shrink-0 font-mono text-[11.5px] tabular text-ink-soft">
                          {formatClockTime(item.scheduledFor, item.timezone || me.workspace.timezone)}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-line-soft px-3 py-2.5 text-[12.5px] text-ink-mute">
                  <div>Nothing queued yet</div>
                  <Link
                    to="/app/schedule"
                    onClick={onNavigate}
                    className="mt-1 inline-flex items-center rounded-full px-2 py-1 text-[12px] font-medium text-ink-soft transition hover:bg-white/[0.06] hover:text-white"
                  >
                    Schedule a message →
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Plan usage + numbers (compact, single block) */}
      <div className="px-3 pb-2 pt-1">
        <div className="overflow-hidden rounded-xl border border-line-soft bg-surface">
          <Link
            to="/app/billing"
            onClick={onNavigate}
            className="group block px-3 py-2.5 transition hover:bg-white/[0.04]"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[12px] font-medium text-ink-soft">{me.plan.name}</span>
              <span className="shrink-0 font-mono text-[11px] tabular text-ink-mute">
                {formatNumber(messagesUsed)} / {formatNumber(messagesLimit)}
              </span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300",
                  quotaPct >= 90 ? "bg-danger/80" : quotaPct >= 70 ? "bg-warn/80" : "bg-white/45",
                )}
                style={{ width: `${Math.max(2, quotaPct)}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-ink-mute">
              <span>{quotaPct}% of monthly messages</span>
              {needsAttention > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-warn">
                  <AlertCircle className="size-3" aria-hidden="true" />
                  {needsAttention} to review
                </span>
              ) : null}
            </div>
          </Link>
          <div className="h-px bg-line-soft" />
          <Link
            to="/app/accounts"
            onClick={onNavigate}
            className="flex h-[32px] items-center justify-between gap-2 px-3 text-[12px] text-ink-mute transition hover:bg-white/[0.04] hover:text-ink-soft"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  (counts?.connectedAccounts ?? 0) > 0 ? "bg-[#6b8f78]" : "bg-white/25",
                )}
                aria-hidden="true"
              />
              <span className="truncate">
                {connectedLabel}
              </span>
            </span>
            <span className="shrink-0 text-ink-mute/60" aria-hidden="true">
              ›
            </span>
          </Link>
        </div>
      </div>

      {/* Footer user profile row */}
      <div className="border-t border-line-soft px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Avatar name={me.user.name || me.user.email} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold leading-tight text-white">{me.user.name}</div>
            <div className="mt-0.5 truncate text-[12px] leading-tight text-ink-mute">{me.workspace.name}</div>
          </div>
          {accounts.length > 0 ? (
            <div className="hidden items-center -space-x-1.5 sm:flex" title={`${accounts.length} WhatsApp number(s)`}>
              {accounts.slice(0, 2).map((acc) => (
                <span
                  key={acc.id}
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full border-2 border-paper-deep text-[10px] font-bold uppercase",
                    acc.status === "connected" ? "bg-white/15 text-white" : "bg-surface-raised text-ink-mute",
                  )}
                >
                  {(acc.label || "W").slice(0, 1)}
                </span>
              ))}
            </div>
          ) : null}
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
  if (pathname.startsWith("/app/schedule")) return "New message";
  if (pathname.startsWith("/app/queue")) return "Queue";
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
            {kind === "status" ? "View Status" : "Review queue"}
          </Link>
        )}
      >
        {kind === "gateway"
          ? "Fastpace has been unable to check WhatsApp updates for five minutes. Check WhatsApp before resending."
          : kind === "webhook"
            ? `${count} pending ${count === 1 ? "update" : "updates"}. Fastpace will retry automatically. Check WhatsApp before resending.`
            : `${count} overdue by more than five minutes. Check the linked number and queue before resending.`}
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
    return () => {
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-paper-deep text-white lg:h-screen lg:overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[288px] bg-paper-deep lg:block">
        <SidebarContent initialOverview={initialOverview} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line-soft bg-paper-deep px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
          className="flex size-8 items-center justify-center rounded-full border border-line-soft bg-surface text-white transition hover:bg-surface-raised"
        >
          <Menu className="size-4" />
        </button>
        <Link to="/app" aria-label="Fastpace dashboard">
          <Logo />
        </Link>
        <Link
          to="/app/schedule"
          aria-label="New message"
          className="flex size-8 items-center justify-center rounded-full bg-white text-[#0e0e0e] transition hover:bg-white/90"
        >
          <Plus className="size-4" strokeWidth={2.4} />
        </Link>
      </header>

      {/* Mobile drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-xs" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[86vw] animate-slide-in border-r border-line-soft bg-paper-deep shadow-pop">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 flex size-8 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </button>
            <SidebarContent onNavigate={() => setMenuOpen(false)} initialOverview={initialOverview} />
          </aside>
        </div>
      ) : null}

      {/* Main */}
      <div className="flex min-h-screen flex-col bg-paper-deep lg:h-screen lg:min-h-0 lg:overflow-hidden lg:pl-[288px]">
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
          <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-5 sm:px-8 sm:py-8 lg:px-10 lg:py-8">
            <DeliveryAlerts key={me.activeWorkspaceId} />
            {pendingPath ? <RouteTransitionSkeleton pathname={pendingPath} /> : <Outlet />}
          </main>

          <footer className="mx-auto w-full max-w-[1200px] border-t border-line-soft px-5 py-5 text-[12.5px] text-ink-mute sm:px-8 lg:px-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {me.workspace.name} · {me.workspace.timezone.replace(/_/g, " ")}
              </span>
              <a href="mailto:hello@fastpace.app" className="transition hover:text-white">
                Need a hand? hello@fastpace.app
              </a>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
