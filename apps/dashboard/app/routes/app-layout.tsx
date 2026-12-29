import * as React from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CircleDashed,
  ChevronsUpDown,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Logo } from "~/components/Logo";
import { Avatar } from "~/components/ui";
import { api, isAbort } from "~/lib/api";
import { zonedParts } from "~/lib/datetime";
import { displayPhone } from "~/lib/format";
import type { OverviewResponse } from "~/lib/types";
import { useWorkspace, WorkspaceProvider } from "~/lib/workspace";
import { cn, formatNumber } from "~/lib/utils";

export function meta() {
  return [{ title: "Dashboard — Fastpace" }];
}

export default function AppLayoutRoute() {
  const navigate = useNavigate();
  const location = useLocation();
  const onUnauthorized = React.useCallback(() => {
    const path = location.pathname + location.search;
    navigate(`/login?redirect=${encodeURIComponent(path)}`, { replace: true });
  }, [navigate, location.pathname, location.search]);
  return (
    <WorkspaceProvider onUnauthorized={onUnauthorized}>
      <AppShell />
    </WorkspaceProvider>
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

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { me, signOut } = useWorkspace();
  const location = useLocation();
  const [tab, setTab] = React.useState<SidebarTab>(() => tabForPath(location.pathname));
  const [overview, setOverview] = React.useState<OverviewResponse | null>(null);
  const [accountIndex, setAccountIndex] = React.useState(0);

  React.useEffect(() => {
    setTab(tabForPath(location.pathname));
  }, [location.pathname]);

  React.useEffect(() => {
    const controller = new AbortController();
    api<OverviewResponse>("/overview", { signal: controller.signal })
      .then((data) => setOverview(data))
      .catch((err) => {
        if (!isAbort(err)) setOverview(null);
      });
    return () => controller.abort();
  }, [me.activeWorkspaceId, location.pathname]);

  const counts = overview?.counts;
  const accounts = overview?.accounts ?? [];
  const selectedAccount = accounts.length > 0 ? accounts[accountIndex % accounts.length] : null;
  const upcomingItems = (overview?.upcoming?.items ?? []).slice(0, 3);

  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const messagesUsed = me.usage.messagesSent;
  const quotaPct = messagesLimit > 0 ? Math.min(100, Math.round((messagesUsed / messagesLimit) * 100)) : 0;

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
              <NavLink to="/app" end onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
                {({ isActive }) => (
                  <>
                    <LayoutDashboard className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">Overview</span>
                  </>
                )}
              </NavLink>
              <NavLink to="/app/queue" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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
              <NavLink to="/app/history" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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
              <NavLink to="/app/contacts" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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
              <NavLink to="/app/status" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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
              <NavLink to="/app/accounts" end onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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
              <NavLink to="/app/billing" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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
              <NavLink to="/app/settings" onClick={onNavigate} className={({ isActive }) => navItemClass(isActive)}>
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

        {/* Active sender / pipeline breakdown */}
        <div className="px-1">
          <button
            type="button"
            onClick={() => {
              if (accounts.length > 1) {
                setAccountIndex((i) => (i + 1) % accounts.length);
              } else {
                onNavigate?.();
              }
            }}
            className="flex w-full items-center gap-2.5 rounded-full px-2 py-1.5 text-left transition hover:bg-white/[0.04]"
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
            {accounts.length > 1 ? (
              <ChevronsUpDown className="size-3.5 shrink-0 text-ink-mute" />
            ) : null}
          </button>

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
            <span
              className="flex size-5 items-center justify-center rounded-md bg-[#4c8bf5] text-[10.5px] font-bold tabular text-white"
              title="Today"
            >
              {todayDay}
            </span>
          </div>

          {upcomingItems.length > 0 ? (
            <div className="space-y-2.5">
              {upcomingItems.map((item) => {
                const name = item.contactName || displayPhone(item.toPhone);
                const preview = item.body?.trim() || (item.mediaKind ? `${item.mediaKind} message` : "Scheduled message");
                return (
                  <Link
                    key={item.id}
                    to="/app/queue"
                    onClick={onNavigate}
                    className="flex items-center gap-2.5 rounded-full px-1 py-1 transition hover:bg-white/[0.04]"
                  >
                    <Avatar name={name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold leading-tight text-white">{name}</div>
                      <div className="mt-0.5 truncate text-[12px] leading-tight text-ink-mute">{preview}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono text-[11.5px] tabular text-ink-soft">
                        {formatClockTime(item.scheduledFor, item.timezone || me.workspace.timezone)}
                      </span>
                      <Send className="size-3 text-ink-mute" />
                    </div>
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

      {/* Compact bottom card (Quire-style) */}
      <div className="px-3 pb-2 pt-1">
        <div className="overflow-hidden rounded-xl border border-line-soft bg-surface">
          {needsAttention > 0 ? (
            <Link
              to={attentionHref}
              onClick={onNavigate}
              className="flex h-[36px] items-center gap-2.5 px-3 text-[12.5px] font-medium text-ink-soft transition hover:bg-white/[0.04] hover:text-white"
            >
              <AlertCircle className="size-3.5 shrink-0 text-ink-mute" />
              <span className="flex-1 truncate">Needs attention</span>
              <span className="flex min-w-[20px] items-center justify-center rounded-md bg-[#f5ecd7]/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular text-[#e6d5b8]">
                {needsAttention}
              </span>
            </Link>
          ) : (
            <Link
              to="/app/billing"
              onClick={onNavigate}
              className="flex h-[36px] items-center gap-2.5 px-3 text-[12.5px] font-medium text-ink-soft transition hover:bg-white/[0.04] hover:text-white"
            >
              <Sparkles className="size-3.5 shrink-0 text-ink-mute" />
              <span className="flex-1 truncate">{me.plan.name} plan</span>
              <span className="font-mono text-[11.5px] tabular text-ink-mute">{quotaPct}% used</span>
            </Link>
          )}
          <div className="h-px bg-line-soft" />
          <Link
            to="/app/accounts"
            onClick={onNavigate}
            className="flex h-[34px] items-center justify-between gap-2 px-3 text-[12px] text-ink-mute transition hover:bg-white/[0.04] hover:text-ink-soft"
          >
            <span className="flex items-center gap-2 truncate">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  (counts?.connectedAccounts ?? 0) > 0 ? "bg-[#6b8f78]" : "bg-white/25",
                )}
              />
              <span className="truncate">
                {counts?.connectedAccounts ?? 0} of {accounts.length || me.usage.accounts} connected
              </span>
            </span>
            <span aria-hidden="true">›</span>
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

function AppShell() {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const location = useLocation();
  const { me } = useWorkspace();
  const pageTitle = pageTitleForPath(location.pathname);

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
        <SidebarContent />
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
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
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
            <Outlet />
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
