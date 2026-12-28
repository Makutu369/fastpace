import * as React from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
  CalendarClock,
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
    "group flex h-[48px] items-center gap-3 rounded-full px-4 text-[16.5px] font-medium transition",
    isActive
      ? "bg-white/[0.1] text-white"
      : "text-ink-soft hover:bg-white/[0.06] hover:text-white",
  );

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { me, signOut } = useWorkspace();
  const location = useLocation();

  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const messagesUsed = me.usage.messagesSent;
  const pct = messagesLimit > 0 ? Math.min(100, Math.round((messagesUsed / messagesLimit) * 100)) : 0;

  const counts: Record<string, number> = {
    queue: me.usage.pendingScheduled,
    accounts: me.usage.accounts,
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-2 pt-5">
        <Link
          to="/app"
          onClick={onNavigate}
          aria-label="Fastpace dashboard"
          className="inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
        >
          <Logo />
        </Link>

      </div>

      <div className="px-4 pb-4 pt-2.5">
        <Link
          to="/app/schedule"
          onClick={onNavigate}
          className={buttonClasses({ variant: "primary", size: "md", className: "w-full" })}
        >
          <Plus className="size-4" strokeWidth={2.4} /> New message
        </Link>
      </div>

      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" aria-label="App">
        <div className="px-3 pb-2 pt-1 text-[13.5px] font-medium text-ink-mute">
          Workspace
        </div>
        <div className="space-y-1">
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
                    <item.icon className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.countKey && count > 0 ? (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[12.5px] tabular",
                          isActive ? "bg-white/15 text-white" : "bg-white/[0.06] text-ink-mute",
                        )}
                      >
                        {count}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>

        <div className="px-3 pb-2 pt-6 text-[13.5px] font-medium text-ink-mute">
          Account
        </div>
        <div className="space-y-1">
          {NAV_ACCOUNT.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) => navItemClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  <item.icon className={cn("size-4 shrink-0", isActive ? "text-white" : "text-ink-mute group-hover:text-white")} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.to === "/app/billing" ? (
                    <span className="text-[12.5px] font-medium text-ink-mute">{me.plan.name}</span>
                  ) : null}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <div className="border-t border-line px-4 pb-4 pt-4">
        <div className="rounded-2xl border border-white/[0.05] bg-surface p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[14px] font-medium text-white">Messages this month</span>
            <span className="font-mono text-[12.5px] tabular text-ink-mute">
              {formatNumber(messagesUsed)} / {formatNumber(messagesLimit)}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                pct >= 90 ? "bg-danger" : pct >= 70 ? "bg-warn" : "bg-brand",
              )}
              style={{ width: `${Math.max(pct, messagesUsed > 0 ? 4 : 0)}%` }}
            />
          </div>
          {location.pathname !== "/app/billing" ? (
            <Link
              to="/app/billing"
              onClick={onNavigate}
              className="mt-2.5 inline-flex text-[13.5px] font-semibold text-brand-bright transition hover:text-pink"
            >
              {me.plan.code === "free" ? "Upgrade plan →" : `${me.plan.name} plan · Manage`}
            </Link>
          ) : (
            <div className="mt-2 text-[13.5px] text-ink-mute">{me.plan.name} plan</div>
          )}
        </div>

        <div className="mt-3.5 flex items-center gap-2.5 px-0.5 pt-1">
          <Avatar name={me.user.name || me.user.email} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14.5px] font-medium text-white">{me.user.name}</div>
            <div className="truncate text-[13px] text-ink-mute">{me.user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            title="Sign out"
            aria-label="Sign out"
            className="flex size-8 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-white"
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
    <div className="min-h-screen bg-paper text-white">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[288px] border-r border-line bg-paper-deep lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-15 items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
          className="flex size-9 items-center justify-center rounded-full border border-line bg-surface text-white"
        >
          <Menu className="size-4" />
        </button>
        <Link to="/app" aria-label="Fastpace dashboard">
          <Logo />
        </Link>
        <Link
          to="/app/schedule"
          aria-label="New message"
          className="flex size-9 items-center justify-center rounded-full bg-white text-[#0e0e0e] transition hover:bg-pink hover:text-white"
        >
          <Plus className="size-4" strokeWidth={2.4} />
        </Link>
      </header>

      {/* Mobile drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-xs" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[86vw] animate-slide-in border-r border-line bg-paper-deep shadow-pop">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 flex size-8 items-center justify-center rounded-full text-ink-mute hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </button>
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      ) : null}

      {/* Main */}
      <div className="lg:pl-[288px]">
        <main className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-9 sm:py-9 lg:px-12 lg:py-11">
          <Outlet />
        </main>
        <footer className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-2 px-5 pb-9 text-[15.5px] text-ink-mute sm:px-9 lg:px-12">
          <span>
            {me.workspace.name} · {me.workspace.timezone.replace(/_/g, " ")}
          </span>
          <a href="mailto:hello@fastpace.app" className="transition hover:text-brand-bright">
            Need a hand? hello@fastpace.app
          </a>
        </footer>
      </div>
    </div>
  );
}
