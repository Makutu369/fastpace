import * as React from "react";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import {
  Activity,
  Check,
  Clock3,
  Globe2,
  MailCheck,
  MailPlus,
  MailWarning,
  Moon,
  RefreshCw,
  Save,
  Shield,
  Sun,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { api, errorMessage } from "~/lib/api";
import type { AuditEntry, Member, MembersResponse, PendingInvite } from "~/lib/types";
import { serverApi, serverLoadMe, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import {
  COMMON_TIMEZONES,
  allTimezones,
  formatFullDateTime,
  formatTimeAgo,
  timezoneLabel,
} from "~/lib/format";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CopyButton,
  Field,
  Input,
  PageHeader,
  Status,
} from "~/components/ui";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectGroup as UiSelectGroup,
  SelectItem as UiSelectItem,
  SelectLabel as UiSelectLabel,
  SelectSeparator as UiSelectSeparator,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "~/components/shadcn/select";
import { LoadError } from "~/components/app-bits";
import { useToast } from "~/components/Toast";
import { cn, isEmail } from "~/lib/utils";

export async function loader({ request }: LoaderFunctionArgs) {
  // Start the team request immediately. The audit log is admin-only, so wait
  // for the role from `/me` (which shares the layout's in-flight request) and
  // skip the audit call entirely for members.
  const teamPromise = serverApi<MembersResponse>(request, "/workspace/members").then(
    (team) => ({ team, error: null as string | null }),
    (err: unknown) => {
      if (err instanceof ServerApiError) return { team: null, error: err.message };
      throw err;
    },
  );
  const auditPromise = serverLoadMe(request).then((me) => {
    const canManage = me?.role === "owner" || me?.role === "admin";
    if (!canManage) return { audit: [] as AuditEntry[], error: null as string | null };
    return serverApi<{ entries: AuditEntry[] }>(request, "/workspace/audit?limit=50").then(
      (res) => ({ audit: res.entries, error: null as string | null }),
      (err: unknown) => {
        if (err instanceof ServerApiError) return { audit: null, error: err.message };
        throw err;
      },
    );
  });
  const [teamResult, auditResult] = await Promise.all([teamPromise, auditPromise]);
  return {
    team: teamResult.team,
    teamError: teamResult.error,
    audit: auditResult.audit,
    auditError: auditResult.error,
  };
}

export function meta() {
  return [{ title: "Settings — PaceSend" }];
}

function roleTone(role: string): "brand" | "slate" {
  if (role === "owner") return "brand";
  return "slate";
}

function roleLabel(role: string): string {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  return "Member";
}

function roleDescription(role: string): string {
  if (role === "owner") return "Full control, including billing and workspace removal.";
  if (role === "admin") return "Can manage numbers, messages, contacts and team.";
  return "Can schedule messages and manage contacts.";
}

function auditActionLabel(action: string): string {
  const words = action.replace(/[._]/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function metadataSummary(metadata: Record<string, unknown> | null | undefined): string {
  if (!metadata) return "";
  return Object.entries(metadata)
    .slice(0, 4)
    .map(([k, v]) => `${k.replace(/([A-Z])/g, " $1").toLowerCase()}: ${typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

export default function SettingsPage() {
  const initialData = useLoaderData<typeof loader>();
  const { me, refresh } = useWorkspace();
  const toast = useToast();
  const tz = me.workspace.timezone || "UTC";
  const canManage = me.role === "owner" || me.role === "admin";
  const isOwner = me.role === "owner";

  // Workspace details
  // Start from the server-safe default so hydration matches, then read the
  // saved preference after mount.
  const [theme, setTheme] = React.useState<"dark" | "light">("dark");
  React.useEffect(() => {
    if (window.localStorage.getItem("fastpace-theme") === "light") setTheme("light");
  }, []);
  const applyTheme = (next: "dark" | "light") => {
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem("fastpace-theme", next);
  };
  const [name, setName] = React.useState(me.workspace.name);
  const [timezone, setTimezone] = React.useState(me.workspace.timezone);
  const [savingWorkspace, setSavingWorkspace] = React.useState(false);
  const [workspaceError, setWorkspaceError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setName(me.workspace.name);
    setTimezone(me.workspace.timezone);
  }, [me.workspace.name, me.workspace.timezone]);

  const zoneOptions = React.useMemo(() => {
    const all = allTimezones();
    const common = COMMON_TIMEZONES;
    const rest = all.filter((z) => !common.includes(z));
    return { common, rest };
  }, []);

  const hasWorkspaceChanges = name.trim() !== me.workspace.name || timezone !== me.workspace.timezone;

  async function saveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setWorkspaceError(null);
    if (name.trim().length < 2) {
      setWorkspaceError("Workspace name must be at least 2 characters.");
      return;
    }
    setSavingWorkspace(true);
    try {
      await api<{ workspace: { id: string; name: string; timezone: string } }>("/workspace", {
        method: "PATCH",
        body: { name: name.trim(), timezone },
      });
      await refresh();
      toast.success("Workspace settings saved.");
    } catch (err) {
      setWorkspaceError(errorMessage(err, "Couldn't save workspace settings."));
    } finally {
      setSavingWorkspace(false);
    }
  }

  // Members & invites
  const [team, setTeam] = React.useState<MembersResponse | null>(() => initialData.team);
  const [teamError, setTeamError] = React.useState<string | null>(() => initialData.teamError);
  const [teamRefreshing, setTeamRefreshing] = React.useState(false);

  const loadTeam = React.useCallback(async (mode: "silent" | "manual" = "silent") => {
    if (mode === "manual") setTeamRefreshing(true);
    try {
      const res = await api<MembersResponse>("/workspace/members");
      setTeam(res);
      setTeamError(null);
    } catch (err) {
      if (mode !== "silent") setTeamError(errorMessage(err, "Couldn't load your team."));
    } finally {
      if (mode === "manual") setTeamRefreshing(false);
    }
  }, []);

  // Invite form
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"member" | "admin">("member");
  const [inviting, setInviting] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<string | null>(null);
  const [inviteLink, setInviteLink] = React.useState<{ url: string; email: string; emailSent: boolean } | null>(null);

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviteError(null);
    setInviteLink(null);
    if (!isEmail(inviteEmail)) {
      setInviteError("Enter a valid email address.");
      return;
    }
    setInviting(true);
    try {
      const res = await api<{
        invite: { id: string; email: string; role: string; expiresAt: string };
        inviteUrl: string;
        emailSent: boolean;
      }>("/workspace/invites", {
        method: "POST",
        body: { email: inviteEmail.trim(), role: inviteRole },
      });
      setInviteLink({ url: res.inviteUrl, email: res.invite.email, emailSent: res.emailSent });
      setInviteEmail("");
      setInviteRole("member");
      toast.success(res.emailSent ? `Invite sent to ${res.invite.email}.` : `Invite created for ${res.invite.email} — share the link below.`);
      void loadTeam("silent");
    } catch (err) {
      setInviteError(errorMessage(err, "Couldn't send that invite."));
    } finally {
      setInviting(false);
    }
  }

  // Member actions
  const [roleUpdatingId, setRoleUpdatingId] = React.useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = React.useState<Member | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const [revokeTarget, setRevokeTarget] = React.useState<PendingInvite | null>(null);
  const [revoking, setRevoking] = React.useState(false);

  async function changeRole(member: Member, role: "admin" | "member") {
    if (role === member.role) return;
    setRoleUpdatingId(member.id);
    try {
      await api<{ member: { id: string; role: string } }>(`/workspace/members/${member.id}`, {
        method: "PATCH",
        body: { role },
      });
      setTeam((prev) =>
        prev ? { ...prev, members: prev.members.map((m) => (m.id === member.id ? { ...m, role } : m)) } : prev,
      );
      toast.success(`${member.name || member.email} is now ${roleLabel(role).toLowerCase()}.`);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't change that role."));
    } finally {
      setRoleUpdatingId(null);
    }
  }

  async function removeMember() {
    if (!removeTarget) return;
    setRemoving(true);
    const leaving = removeTarget.userId === me.user.id;
    try {
      await api<{ ok: boolean }>(`/workspace/members/${removeTarget.id}`, { method: "DELETE" });
      setRemoveTarget(null);
      if (leaving) {
        toast.success("You left the workspace.");
        window.location.assign("/app");
        return;
      }
      toast.success(`${removeTarget.name || removeTarget.email} was removed from the workspace.`);
      void loadTeam("silent");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't remove that member."));
    } finally {
      setRemoving(false);
    }
  }

  async function revokeInvite() {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api<{ ok: boolean }>(`/workspace/invites/${revokeTarget.id}`, { method: "DELETE" });
      toast.success(`Invite for ${revokeTarget.email} was revoked.`);
      if (inviteLink?.email === revokeTarget.email) setInviteLink(null);
      setRevokeTarget(null);
      void loadTeam("silent");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't revoke that invite."));
    } finally {
      setRevoking(false);
    }
  }

  // Audit log
  const [audit, setAudit] = React.useState<AuditEntry[] | null>(() => initialData.audit);
  const [auditError, setAuditError] = React.useState<string | null>(() => initialData.auditError);
  const [auditRefreshing, setAuditRefreshing] = React.useState(false);

  const loadAudit = React.useCallback(async (mode: "initial" | "manual" = "initial") => {
    if (!canManage) return;
    if (mode === "manual") setAuditRefreshing(true);
    try {
      const res = await api<{ entries: AuditEntry[] }>("/workspace/audit?limit=50");
      setAudit(res.entries);
      setAuditError(null);
    } catch (err) {
      setAuditError(errorMessage(err, "Couldn't load the activity log."));
    } finally {
      if (mode === "manual") setAuditRefreshing(false);
    }
  }, [canManage]);

  const memberCount = team?.members.length ?? 0;

  return (
    <div className="space-y-7">
      <PageHeader
        title="Workspace settings"
        description="Your workspace details, who's on the team, and a record of important actions."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
          <div>
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-white">Appearance</h2>
            <p className="mt-0.5 text-[14px] text-ink-mute">Choose how PaceSend looks on this device.</p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] p-1" role="group" aria-label="Theme">
            <Button
              type="button"
              variant={theme === "dark" ? "lime" : "ghost"}
              size="sm"
              onClick={() => applyTheme("dark")}
              aria-pressed={theme === "dark"}
              className="h-8 rounded-full px-3.5 text-[13px] font-medium"
            >
              <Moon className="size-3.5" /> Dark
            </Button>
            <Button
              type="button"
              variant={theme === "light" ? "lime" : "ghost"}
              size="sm"
              onClick={() => applyTheme("light")}
              aria-pressed={theme === "light"}
              className="h-8 rounded-full px-3.5 text-[13px] font-medium"
            >
              <Sun className="size-3.5" /> Light
            </Button>
          </div>
        </div>
      </Card>

      {!canManage ? (
        <Alert tone="info" title="You have member access">
          You can view workspace details and your team. Ask the workspace owner or an admin if you need to change settings or invite people.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        {/* Workspace details */}
        <Card className="overflow-hidden">
          <CardHeader
            title="Workspace details"
            description="Name and timezone used across the dashboard and when scheduling messages."
          />
          <form onSubmit={saveWorkspace} className="space-y-4 px-5 pb-5 sm:px-6 sm:pb-6" noValidate>
            <Field label="Workspace name" htmlFor="ws-name">
              <Input
                id="ws-name"
                value={name}
                disabled={!canManage || savingWorkspace}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
              />
            </Field>
            <Field
              label="Timezone"
              htmlFor="ws-timezone"
              hint="Detected from your location when the workspace was created. You can change the timezone used for scheduling here."
            >
              <UiSelect value={timezone} onValueChange={setTimezone} disabled={!canManage || savingWorkspace}>
                <UiSelectTrigger id="ws-timezone" className="h-10 w-full rounded-full px-4 text-[14.5px]">
                  <UiSelectValue placeholder="Choose a timezone" />
                </UiSelectTrigger>
                <UiSelectContent className="max-h-[min(60vh,380px)]">
                  {!zoneOptions.common.includes(timezone) && !zoneOptions.rest.includes(timezone) ? (
                    <UiSelectItem value={timezone}>{timezone}</UiSelectItem>
                  ) : null}
                  <UiSelectGroup>
                    <UiSelectLabel>Common timezones</UiSelectLabel>
                    {zoneOptions.common.map((zone) => (
                      <UiSelectItem key={zone} value={zone}>
                        {timezoneLabel(zone)}
                      </UiSelectItem>
                    ))}
                  </UiSelectGroup>
                  <UiSelectSeparator />
                  <UiSelectGroup>
                    <UiSelectLabel>All timezones</UiSelectLabel>
                    {zoneOptions.rest.map((zone) => (
                      <UiSelectItem key={zone} value={zone}>
                        {timezoneLabel(zone)}
                      </UiSelectItem>
                    ))}
                  </UiSelectGroup>
                </UiSelectContent>
              </UiSelect>
            </Field>
            {workspaceError ? (
              <div className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[14.5px] font-medium text-[#fecaca]" role="alert">
                {workspaceError}
              </div>
            ) : null}
            {canManage ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="inline-flex items-center gap-1.5 text-[14px] text-ink-mute">
                  <Globe2 className="size-3.5" /> Current: {timezoneLabel(me.workspace.timezone)}
                </span>
                <Button type="submit" loading={savingWorkspace} disabled={!hasWorkspaceChanges || savingWorkspace}>
                  {!savingWorkspace ? <Save className="size-4" /> : null}
                  Save changes
                </Button>
              </div>
            ) : null}
          </form>
          <div className="border-t border-line-soft bg-paper/50 px-5 py-3.5 text-[14px] text-ink-mute sm:px-6">
            Plan: <span className="font-semibold text-ink">{me.plan.name}</span> · Workspace ID: <span className="font-mono text-[13px]">{me.workspace.id}</span>
          </div>
        </Card>

        {/* Profile */}
        <Card className="overflow-hidden">
          <CardHeader title="Your account" description="The details tied to how you sign in." />
          <div className="flex items-start gap-3.5 px-5 pb-5 sm:px-6 sm:pb-6">
            <Avatar name={me.user.name || me.user.email} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[16px] font-semibold text-ink">{me.user.name || "No name set"}</div>
              <div className="truncate text-[15px] text-ink-mute">{me.user.email}</div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-2">
                <Badge tone={roleTone(me.role)}>{roleLabel(me.role)} in this workspace</Badge>
                {me.user.emailVerified ? (
                  <Status tone="green" icon={MailCheck}>
                    Email verified
                  </Status>
                ) : (
                  <Status tone="amber" icon={MailWarning}>
                    Email not verified
                  </Status>
                )}
              </div>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink-mute">
                Want a different password? Sign out and use “Forgot password?” on the sign-in page to reset it.
              </p>
            </div>
          </div>
          {me.workspaces.length > 1 ? (
            <div className="border-t border-line-soft bg-paper/50 px-5 py-3.5 text-[14px] text-ink-mute sm:px-6">
              You belong to {me.workspaces.length} workspaces — switch between them from the sidebar.
            </div>
          ) : null}
        </Card>
      </div>

      {/* Members & invites */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Team members"
          description={`${memberCount} member${memberCount === 1 ? "" : "s"} in ${me.workspace.name}.`}
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadTeam("manual")} loading={teamRefreshing}>
              {!teamRefreshing ? <RefreshCw className="size-3.5" /> : null}
              Refresh
            </Button>
          }
        />

        {teamError && !team ? (
          <div className="border-t border-line-soft">
            <LoadError message={teamError} onRetry={() => void loadTeam("manual")} className="border-0 shadow-none" />
          </div>
        ) : team ? (
          <>
            <ul className="divide-y divide-line-soft border-t border-line-soft">
              {team.members.map((m) => {
                const isSelf = m.userId === me.user.id;
                const canEditRole = canManage && m.role !== "owner" && !isSelf;
                const canRemove = canManage && m.role !== "owner" && (isOwner || isSelf || m.role !== "admin");
                return (
                  <li key={m.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={m.name || m.email} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-[16px] font-semibold text-ink">{m.name || m.email.split("@")[0]}</span>
                          {isSelf ? <Badge tone="slate">You</Badge> : null}
                        </div>
                        <div className="truncate text-[14.5px] text-ink-mute">{m.email}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-12 sm:justify-end sm:pl-0">
                      {canEditRole ? (
                        <UiSelect
                          value={m.role}
                          onValueChange={(value) => void changeRole(m, value as "admin" | "member")}
                          disabled={roleUpdatingId === m.id}
                        >
                          <UiSelectTrigger
                            aria-label={`Role for ${m.name || m.email}`}
                            className="h-8 w-[118px] rounded-full text-[14.5px] font-semibold"
                          >
                            <UiSelectValue />
                          </UiSelectTrigger>
                          <UiSelectContent>
                            <UiSelectItem value="member">Member</UiSelectItem>
                            <UiSelectItem value="admin">Admin</UiSelectItem>
                          </UiSelectContent>
                        </UiSelect>
                      ) : (
                        <Badge tone={roleTone(m.role)}>{roleLabel(m.role)}</Badge>
                      )}
                      {canRemove ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setRemoveTarget(m)}
                          className={cn("text-ink-mute", isSelf ? "hover:text-warn" : "hover:text-danger")}
                        >
                          {isSelf && !isOwner ? <UserMinus className="size-3.5" /> : <Trash2 className="size-3.5" />}
                          {isSelf ? "Leave" : "Remove"}
                        </Button>
                      ) : null}
                      {!canManage ? <span className="text-[14px] text-ink-mute">{roleDescription(m.role)}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Invite form */}
            {canManage ? (
              <div className="border-t border-line-soft bg-paper/40 px-5 py-5 sm:px-6">
                <div className="mb-3 flex items-center gap-2">
                  <MailPlus className="size-4 shrink-0 text-ink-mute" />
                  <div>
                    <h3 className="text-[16px] font-semibold text-ink">Invite someone to {me.workspace.name}</h3>
                    <p className="text-[14px] text-ink-mute">They&apos;ll get an email link to join this workspace. Invites expire after 7 days.</p>
                  </div>
                </div>
                <form onSubmit={sendInvite} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-end" noValidate>
                  <Field label="Email address" htmlFor="invite-email">
                    <Input
                      id="invite-email"
                      type="email"
                      placeholder="teammate@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      disabled={inviting}
                      autoComplete="off"
                    />
                  </Field>
                  <Field label="Role" htmlFor="invite-role">
                    <UiSelect
                      value={inviteRole}
                      onValueChange={(value) => setInviteRole(value as "admin" | "member")}
                      disabled={inviting}
                    >
                      <UiSelectTrigger id="invite-role" className="h-10 w-full rounded-full px-4 text-[14.5px]">
                        <UiSelectValue />
                      </UiSelectTrigger>
                      <UiSelectContent>
                        <UiSelectItem value="member">Member</UiSelectItem>
                        <UiSelectItem value="admin">Admin</UiSelectItem>
                      </UiSelectContent>
                    </UiSelect>
                  </Field>
                  <Button type="submit" loading={inviting} disabled={inviting} className="h-10">
                    {!inviting ? <UserPlus className="size-4" /> : null}
                    Send invite
                  </Button>
                </form>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-mute">
                  <span className="font-semibold text-ink">{roleLabel(inviteRole)}:</span> {roleDescription(inviteRole)}
                </p>
                {inviteError ? (
                  <div className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[14.5px] font-medium text-[#fecaca]" role="alert">
                    {inviteError}
                  </div>
                ) : null}
                {inviteLink ? (
                  <div className="mt-4 rounded-xl border border-[#10b981]/30 bg-[#10b981]/14 p-3.5">
                    <div className="flex items-start gap-2 text-[14.5px] leading-relaxed text-[#a7f3d0]">
                      <Check className="mt-0.5 size-4 shrink-0" />
                      <div>
                        {inviteLink.emailSent ? (
                          <>
                            Invite email sent to <span className="font-semibold">{inviteLink.email}</span>. You can also share this link directly:
                          </>
                        ) : (
                          <>
                            Invite created for <span className="font-semibold">{inviteLink.email}</span>. Email delivery isn&apos;t configured on this
                            deployment, so copy and share this link yourself:
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <code className="min-w-0 flex-1 break-all rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-[13.5px] text-ink">
                        {inviteLink.url}
                      </code>
                      <CopyButton value={inviteLink.url} label="Copy link" variant="secondary" size="sm" />
                    </div>
                  </div>
                ) : null}

                {team.invites.length > 0 ? (
                  <div className="mt-5">
                    <h4 className="text-[14px] font-medium text-ink-mute">
                      Pending invites ({team.invites.length})
                    </h4>
                    <ul className="mt-2 divide-y divide-line-soft rounded-xl border border-white/[0.05] bg-surface">
                      {team.invites.map((inv) => (
                        <li key={inv.id} className="flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[15.5px] font-semibold text-ink">{inv.email}</span>
                              <Badge tone={roleTone(inv.role)}>{roleLabel(inv.role)}</Badge>
                            </div>
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[13.5px] text-ink-mute">
                              <Clock3 className="size-3" /> Expires {formatFullDateTime(inv.expiresAt, tz)}
                            </div>
                            <div className="mt-1 break-all font-mono text-[12.5px] text-ink-mute">{inv.inviteUrl}</div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <CopyButton value={inv.inviteUrl} label="Copy link" size="sm" />
                            <Button variant="ghost" size="sm" onClick={() => setRevokeTarget(inv)} className="text-ink-mute hover:text-danger">
                              Revoke
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </Card>

      {/* Audit log */}
      {canManage ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Activity log"
            description="A record of important workspace changes, newest first."
            action={
              <Button variant="secondary" size="sm" onClick={() => void loadAudit("manual")} loading={auditRefreshing}>
                {!auditRefreshing ? <RefreshCw className="size-3.5" /> : null}
                Refresh
              </Button>
            }
          />
          {auditError && !audit ? (
            <div className="border-t border-line-soft">
              <LoadError message={auditError} onRetry={() => void loadAudit("manual")} className="border-0 shadow-none" />
            </div>
          ) : !audit ? null : audit.length === 0 ? (
            <div className="border-t border-line-soft px-5 py-10 text-center sm:px-6">
              <span className="mx-auto flex size-10 items-center justify-center rounded-xl bg-paper text-ink-mute">
                <Activity className="size-4.5" />
              </span>
              <p className="mt-2 text-[15.5px] font-medium text-ink">No activity recorded yet</p>
              <p className="mt-0.5 text-[14.5px] text-ink-mute">Changes to numbers, messages, billing and team members will show up here.</p>
            </div>
          ) : (
            <ul className="max-h-[420px] divide-y divide-line-soft overflow-y-auto border-t border-line-soft">
              {audit.map((entry) => {
                const summary = metadataSummary(entry.metadata);
                return (
                  <li key={entry.id} className="flex items-start gap-3 px-5 py-3 sm:px-6">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-paper text-ink-soft">
                      <Activity className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <span className="text-[15px] font-semibold text-ink">{auditActionLabel(entry.action)}</span>
                        <span className="text-[13.5px] text-ink-mute" title={formatFullDateTime(entry.createdAt, tz)}>
                          {formatTimeAgo(entry.createdAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[14px] text-ink-mute">
                        {entry.actorName || entry.actorEmail || "System"}
                        {entry.targetType ? ` · ${entry.targetType.replace(/_/g, " ")}` : ""}
                      </div>
                      {summary ? <div className="mt-1 break-words text-[13.5px] leading-relaxed text-ink-soft">{summary}</div> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.05] bg-surface/70 px-4 py-3 text-[14px] leading-relaxed text-ink-soft">
        <Shield className="mt-0.5 size-3.5 shrink-0 text-brand-bright" />
        <span>
          Roles: <span className="font-semibold text-ink">Owners</span> manage everything including billing and removing admins;{" "}
          <span className="font-semibold text-ink">Admins</span> manage numbers, messages, contacts and invites;{" "}
          <span className="font-semibold text-ink">Members</span> can schedule messages and manage contacts.
        </span>
      </div>

      <ConfirmDialog
        open={!!removeTarget}
        onClose={() => (removing ? undefined : setRemoveTarget(null))}
        onConfirm={() => void removeMember()}
        title={
          removeTarget?.userId === me.user.id
            ? "Leave this workspace?"
            : `Remove ${removeTarget?.name || removeTarget?.email || "this member"}?`
        }
        description={
          removeTarget?.userId === me.user.id ? (
            <>
              You&apos;ll lose access to <span className="font-semibold text-ink">{me.workspace.name}</span> immediately. You can rejoin later if someone
              invites you again.
            </>
          ) : (
            <>
              <span className="font-semibold text-ink">{removeTarget?.name || removeTarget?.email}</span> will lose access to{" "}
              <span className="font-semibold text-ink">{me.workspace.name}</span> right away. Messages they scheduled stay in your messages.
            </>
          )
        }
        confirmLabel={removeTarget?.userId === me.user.id ? "Leave workspace" : "Remove member"}
        tone="danger"
        loading={removing}
      />

      <ConfirmDialog
        open={!!revokeTarget}
        onClose={() => (revoking ? undefined : setRevokeTarget(null))}
        onConfirm={() => void revokeInvite()}
        title="Revoke this invite?"
        description={
          revokeTarget ? (
            <>
              The invite link sent to <span className="font-semibold text-ink">{revokeTarget.email}</span> will stop working immediately.
            </>
          ) : null
        }
        confirmLabel="Revoke invite"
        tone="danger"
        loading={revoking}
      />

    </div>
  );
}
