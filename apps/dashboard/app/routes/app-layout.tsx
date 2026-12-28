import * as React from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
  CalendarClock,
  ChevronDown,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { Logo } from "~/components/Logo";
import { Avatar, buttonClasses } from "~/components/ui";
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

const NAV_MAIN = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/queue", label: "Queue", icon: CalendarClock, end: false, countKey: "queue" as const },
  { to: "/app/history", label: "History", icon: History, end: false },
  { to: "/app/contacts", label: "Contacts", icon: Users, end: false },
  { to: "/app/accounts", label: "WhatsApp numbers", icon: Smartphone, end: false, countKey: "accounts" as const },
];

const NAV_ACCOUNT = [
  { to: "/app/billing", label: "Billing & plan", icon: CreditCard },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

const navItemClass = (isActive: boolean) =>
  cn(
    "group flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition",
    isActive
      ? "border border-line bg-surface text-ink shadow-[0_1px_2px_rgba(13,13,12,0.05)]"
      : "border border-transparent text-ink-soft hover:bg-ink/[0.045] hover:text-ink",
  );

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { me, signOut, setActiveWorkspace } = useWorkspace();
  const location = useLocation();
  const [switching, setSwitching] = React.useState(false);

  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const messagesUsed = me.usage.messagesSent;
  const pct = messagesLimit > 0 ? Math.min(100, Math.round((messagesUsed / messagesLimit) * 100)) : 0;

  const counts: Record<string, number> = {
    queue: me.usage.pendingScheduled,
    accounts: me.usage.accounts,
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-2 pt-4">
        <Link
          to="/app"
          onClick={onNavigate}
          aria-label="Fastpace dashboard"
          className="inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        >
          <Logo />
        </Link>

        <div className="mt-4">
          {me.workspaces.length > 1 ? (
            <div className="relative">
              <select
                aria-label="Active workspace"
                value={me.activeWorkspaceId}
                disabled={switching}
                onChange={(e) => {
                  setSwitching(true);
                  void setActiveWorkspace(e.target.value).finally(() => setSwitching(false));
                }}
                className="h-9 w-full cursor-pointer appearance-none truncate rounded-lg border border-line bg-surface pl-2.5 pr-8 text-[13px] font-medium text-ink focus:border-ink/30 focus:outline-none"
              >
                {me.workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-mute" />
            </div>
          ) : (
            <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5">
              <span className="truncate text-[13px] font-medium text-ink" title={me.workspace.name}>
                {me.workspace.name}
              </span>
              <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.04em] text-ink-mute">{me.role}</span>
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pb-4 pt-2">
        <Link
          to="/app/schedule"
          onClick={onNavigate}
          className={buttonClasses({ variant: "primary", size: "md", className: "w-full" })}
        >
          <Plus className="size-4" strokeWidth={2.2} /> New message
        </Link>
      </div>

      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" aria-label="App">
        <div className="px-2.5 pb-2 pt-1 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink-mute">
          Workspace
        </div>
        <div className="space-y-0.5">
          {NAV_MAIN.map((item) => {
            const count = item.countKey ? counts[item.countKey] : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) => navItemClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    <item.icon className={cn("size-4 shrink-0", isActive ? "text-ink" : "text-ink-mute group-hover:text-ink-soft")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.countKey && count > 0 ? (
                      <span className="font-mono text-[10.5px] tabular text-ink-mute">{count}</span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>

        <div className="px-2.5 pb-2 pt-6 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink-mute">
          Account
        </div>
        <div className="space-y-0.5">
          {NAV_ACCOUNT.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) => navItemClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  <item.icon className={cn("size-4 shrink-0", isActive ? "text-ink" : "text-ink-mute group-hover:text-ink-soft")} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.to === "/app/billing" ? (
                    <span className="font-mono text-[10px] uppercase tracking-[0.04em] text-ink-mute">{me.plan.name}</span>
                  ) : null}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <div className="border-t border-line px-4 pb-4 pt-4">
        <div className="px-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12px] font-medium text-ink">Messages this month</span>
            <span className="font-mono text-[10.5px] tabular text-ink-mute">
              {formatNumber(messagesUsed)} / {formatNumber(messagesLimit)}
            </span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
            <div
              className={cn("h-full rounded-full transition-all", pct >= 90 ? "bg-danger" : pct >= 70 ? "bg-sun" : "bg-brand")}
              style={{ width: `${Math.max(pct, messagesUsed > 0 ? 4 : 0)}%` }}
            />
          </div>
          {location.pathname !== "/app/billing" ? (
            <Link
              to="/app/billing"
              onClick={onNavigate}
              className="mt-2 inline-flex text-[11.5px] font-medium text-ink-soft underline decoration-line underline-offset-4 transition hover:text-ink hover:decoration-ink"
            >
              {me.plan.code === "free" ? "Upgrade plan" : `${me.plan.name} plan · Manage`}
            </Link>
          ) : (
            <div className="mt-2 text-[11.5px] text-ink-mute">{me.plan.name} plan</div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2.5 border-t border-line-soft pt-3.5">
          <Avatar name={me.user.name || me.user.email} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium text-ink">{me.user.name}</div>
            <div className="truncate text-[11px] text-ink-mute">{me.user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            title="Sign out"
            aria-label="Sign out"
            className="flex size-7 items-center justify-center rounded-md text-ink-mute transition hover:bg-ink/[0.05] hover:text-ink"
          >
            <LogOut className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function AppShell() {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const location = useLocation();
  const { me } = useWorkspace();

  React.useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  React.useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-paper">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-line bg-paper-deep/55 lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
          className="flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-ink"
        >
          <Menu className="size-4" />
        </button>
        <Link to="/app" aria-label="Fastspace dashboard">
          <Logo />
        </Link>
        <Link
          to="/app/schedule"
          aria-label="New message"
          className="flex size-9 items-center justify-center rounded-lg bg-ink text-white"
        >
          <Plus className="size-4" />
        </Link>
      </header>

      {/* Mobile drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-ink/40" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[86vw] animate-slide-in border-r border-line bg-paper shadow-pop">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 flex size-8 items-center justify-center rounded-md text-ink-mute hover:bg-ink/5 hover:text-ink"
            >
              <X className="size-4" />
            </button>
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      ) : null}

      {/* Main */}
      <div className="lg:pl-[248px]">
        <main className="mx-auto w-full max-w-[1160px] px-4 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-9">
          <Outlet />
        </main>
        <footer className="mx-auto flex w-full max-w-[1160px] flex-wrap items-center justify-between gap-2 px-4 pb-8 text-[11.5px] text-ink-mute sm:px-8 lg:px-10">
          <span>
            {me.workspace.name} · {me.workspace.timezone.replace(/_/g, " ")}
          </span>
          <a href="mailto:hello@fastpace.app" className="hover:text-ink">
            Need a hand? hello@fastpace.app
          </a>
        </footer>
      </div>
    </div>
  );
}
