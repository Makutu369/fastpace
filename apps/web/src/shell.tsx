import { createContext, useContext, useState, useEffect } from "react";
import { Link, Outlet, useLocation } from "@tanstack/react-router";
import {
  LayoutGrid,
  Clock3,
  CircleDashed,
  Users,
  History,
  Smartphone,
  CreditCard,
  Settings,
  Plus,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Globe2,
} from "lucide-react";
import { authClient, storeWorkspaceId, ApiError, useResource, type MeResponse } from "./data";
import { Brand, Loading, Problem, useAction } from "./ui";
const Context = createContext<MeResponse | null>(null);
export function useMe() {
  return useContext(Context)!;
}
const links = [
  ["/app", "Overview", LayoutGrid],
  ["/app/queue", "Queue", Clock3],
  ["/app/status", "Status", CircleDashed],
  ["/app/history", "History", History],
  ["/app/contacts", "Contacts", Users],
  ["/app/accounts", "Numbers", Smartphone],
  ["/app/billing", "Billing", CreditCard],
  ["/app/settings", "Settings", Settings],
] as const;
export function Shell() {
  const [open, set] = useState(false);
  const locationState = useLocation();
  const a = useAction();
  const { data: me, error, refetch } = useResource<MeResponse>("/me", true, 60000);
  const alerts = useResource<{ alerts: { kind: string; count: number }[] }>(
    "/overview/alerts",
    !!me,
    60000,
  );
  useEffect(() => {
    set(false);
  }, [locationState.href]);
  useEffect(() => {
    if (error instanceof ApiError && error.status === 401)
      location.replace("/login?redirect=" + encodeURIComponent(location.pathname + location.search));
  }, [error]);
  useEffect(() => {
    if (me) storeWorkspaceId(me.activeWorkspaceId);
  }, [me?.activeWorkspaceId]);
  if (!me || (error instanceof ApiError && error.status === 401))
    return (
      <main className="center">
        <Brand />
        {error && !(error instanceof ApiError && error.status === 401) ? (
          <Problem error={error} retry={refetch} />
        ) : (
          <Loading />
        )}
      </main>
    );
  const active = links.find(
    ([url]) =>
      locationState.pathname === url || (url !== "/app" && locationState.pathname.startsWith(url + "/")),
  );
  return (
    <Context.Provider value={me}>
      <div className="workspace">
        {open && <button aria-label="Dismiss navigation" className="scrim" onClick={() => set(false)} />}
        <aside className={open ? "open" : ""}>
          <div className="row">
            <Brand />
            <button className="menu icon" aria-label="Close menu" onClick={() => set(false)}>
              <X />
            </button>
          </div>
          <Link to="/app/schedule" className="btn primary">
            <Plus />
            New post
          </Link>
          <nav>
            {links.map(([url, name, I], i) => (
              <div key={url}>
                {(i === 0 || i === 5) && <small className="navLabel">{i ? "Manage" : "Workspace"}</small>}
                <Link to={url} activeOptions={{ exact: i === 0 }}>
                  <I />
                  {name}
                </Link>
              </div>
            ))}
          </nav>
          <div className="asideFoot">
            <Link to="/app/billing" className="usage">
              <div className="row">
                {me.plan.name} plan
                <ChevronRight />
              </div>
              <progress
                max={me.plan.limits.maxMessagesPerMonth || 1}
                value={me.plan.limits.maxMessagesPerMonth ? me.usage.messagesSent : 0}
              />
              <small>
                {me.usage.messagesSent} of {me.plan.limits.maxMessagesPerMonth ?? "unlimited"} messages
              </small>
            </Link>
            <div className="row">
              <span className="avatar">{me.user.name.slice(0, 1)}</span>
              <div className="grow">
                <strong>{me.user.name}</strong>
                <small>{me.user.email}</small>
              </div>
              <button
                aria-label="Log out"
                className="icon"
                onClick={() =>
                  a.run(
                    async () => {
                      const r = await authClient.signOut();
                      if (r.error) throw new Error(r.error.message);
                      storeWorkspaceId(null);
                      location.replace("/login");
                    },
                    "",
                    false,
                  )
                }
              >
                <LogOut />
              </button>
            </div>
            {a.feedback}
          </div>
        </aside>
        <div className="desk">
          <header className="bar">
            <button className="menu icon" aria-label="Open menu" onClick={() => set(true)}>
              <Menu />
            </button>
            {me.workspaces.length > 1 ? (
              <select
                aria-label="Workspace"
                value={me.activeWorkspaceId}
                onChange={(e) => {
                  storeWorkspaceId(e.target.value);
                  location.assign("/app");
                }}
              >
                {me.workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            ) : (
              <strong>{me.workspace.name}</strong>
            )}
            <ChevronRight />
            {active?.[1] || "New post"}
            <small className="flex">
              <Globe2 />
              {me.workspace.timezone}
            </small>
          </header>
          <main className="stack" key={me.activeWorkspaceId}>
            {alerts.data?.alerts.map((x) => (
              <div key={x.kind} className="notice warn">
                {x.kind === "gateway"
                  ? "WhatsApp connection check failed"
                  : x.count + " delayed " + x.kind + " updates"}
                . Check WhatsApp before resending.
              </div>
            ))}
            <Outlet />
          </main>
        </div>
      </div>
    </Context.Provider>
  );
}
