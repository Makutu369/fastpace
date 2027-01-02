import { Button } from "@/components/ui/button";
import { SelectItem } from "@/components/ui/select";
import { Choice, Usage } from "./controls";
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarInset,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Alert, AlertDescription } from "@/components/ui/alert";

import { createContext, useContext, useEffect } from "react";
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
  const locationState = useLocation();

  const { data: me, error, refetch } = useResource<MeResponse>("/me", true, 60000);
  const alerts = useResource<{ alerts: { kind: string; count: number }[] }>("/overview/alerts", !!me, 60000);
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
      <SidebarProvider className="workspace">
        <Navigation />
        <SidebarInset className="desk min-w-0">
          <header className="bar">
            <SidebarTrigger aria-label="Toggle navigation" />
            <Separator orientation="vertical" className="data-[orientation=vertical]:h-4" />
            {me.workspaces.length > 1 ? (
              <Choice
                aria-label="Workspace"
                value={me.activeWorkspaceId}
                onValueChange={(v) => {
                  storeWorkspaceId(v);
                  location.assign("/app");
                }}
              >
                {me.workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </Choice>
            ) : (
              <strong>{me.workspace.name}</strong>
            )}
            <ChevronRight />
            {active?.[1] || "New post"}
            <small className="inlineItems">
              <Globe2 />
              {me.workspace.timezone}
            </small>
          </header>
          <div className="stack content" key={me.activeWorkspaceId}>
            {alerts.data?.alerts.map((x) => (
              <Alert key={x.kind} variant="destructive">
                <AlertDescription>
                  {x.kind === "gateway"
                    ? "WhatsApp connection check failed"
                    : x.count + " delayed " + x.kind + " updates"}
                  . Check WhatsApp before resending.
                </AlertDescription>
              </Alert>
            ))}
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </Context.Provider>
  );
}

function Navigation() {
  const me = useMe(),
    a = useAction(),
    locationState = useLocation();
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    setOpenMobile(false);
  }, [locationState.href, setOpenMobile]);
  return (
    <Sidebar>
      <SidebarHeader className="gap-5 p-4">
        <div className="row">
          <Brand />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close menu"
            className="md:hidden"
            onClick={() => setOpenMobile(false)}
          >
            <X />
          </Button>
        </div>
        <Button asChild>
          <Link to="/app/schedule">
            <Plus />
            New post
          </Link>
        </Button>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 flex-1" type="hover">
          <nav aria-label="Workspace navigation">
            {[links.slice(0, 5), links.slice(5)].map((group, i) => (
              <SidebarGroup key={i} className="px-3 py-1">
                <SidebarGroupLabel>{i ? "Manage" : "Workspace"}</SidebarGroupLabel>
                <SidebarMenu>
                  {group.map(([url, name, Icon]) => (
                    <SidebarMenuItem key={url}>
                      <SidebarMenuButton
                        asChild
                        isActive={
                          locationState.pathname === url ||
                          (url !== "/app" && locationState.pathname.startsWith(url + "/"))
                        }
                        className="h-9 gap-3 px-3"
                      >
                        <Link
                          to={url}
                          activeOptions={{ exact: url === "/app" }}
                          onClick={() => setOpenMobile(false)}
                        >
                          <Icon />
                          <span>{name}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </nav>
        </ScrollArea>
      </SidebarContent>
      <SidebarFooter className="gap-4 p-4">
        <Link to="/app/billing" className="usage rounded-lg border p-3 text-[13px] hover:bg-sidebar-accent">
          <div className="row">
            {me.plan.name} plan <ChevronRight />
          </div>
          <Usage
            label="Monthly messages"
            used={me.usage.messagesSent}
            limit={me.plan.limits.maxMessagesPerMonth}
          />
          <small>
            {me.usage.messagesSent} of {me.plan.limits.maxMessagesPerMonth ?? "unlimited"} messages
          </small>
        </Link>
        <div className="row">
          <Avatar>
            <AvatarFallback>{me.user.name.slice(0, 1)}</AvatarFallback>
          </Avatar>
          <div className="rowText">
            <strong>{me.user.name}</strong>
            <small>{me.user.email}</small>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Log out"
                disabled={a.busy}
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
              </Button>
            </TooltipTrigger>
            <TooltipContent>Log out</TooltipContent>
          </Tooltip>
        </div>
        {a.feedback}
      </SidebarFooter>
    </Sidebar>
  );
}
