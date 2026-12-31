import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { DEFAULT_TIMEZONE, getMonthRangeUtc, isValidTimeZone } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { createApp, requireAuth, requireWorkspace, type AppContext } from "../context";
import { getWorkspacePlan, getWorkspaceUsage } from "../services/usage";
import { listScheduledView } from "./scheduled";
import { resolveRequestLocation } from "../location";
import { localizePlansForCountry } from "../services/pricing";

const app = createApp();

// Public list of plans for the pricing page.
app.get("/plans", async (c) => {
  const rows = await c.var.db
    .select()
    .from(schema.plans)
    .where(and(eq(schema.plans.isActive, true), eq(schema.plans.isPublic, true)))
    .orderBy(schema.plans.sortOrder);
  const location = await resolveRequestLocation(c.req.raw, null, {
    allowEgressLookup: c.env.ENVIRONMENT !== "production",
  });
  const priced = await localizePlansForCountry(rows, location.country);
  return c.json({
    plans: priced.map((p) => ({
      code: p.code,
      name: p.name,
      description: p.description,
      priceMinor: p.priceMinor,
      currency: p.currency,
      interval: p.interval,
      limits: p.limits,
      features: p.features ?? [],
    })),
  });
});

app.get("/time", (c) => c.json({ now: new Date().toISOString() }));

app.use("/me", requireAuth);
app.get("/me", async (c) => {
  const db = c.var.db;
  const user = c.var.user;
  const memberships = c.var.memberships;

  const requested = c.req.header("x-workspace-id")?.trim();
  const active = (requested && memberships.find((m) => m.workspace.id === requested)) || memberships[0];
  if (!active) throw new Error("No workspace found for this account");

  const [plan, usage] = await Promise.all([
    getWorkspacePlan(db, active.workspace),
    getWorkspaceUsage(db, active.workspace),
  ]);
  return c.json({
    user: { id: user.id, name: user.name, email: user.email, emailVerified: !!user.emailVerified, image: user.image ?? null },
    workspaces: memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      timezone: m.workspace.timezone,
      role: m.role,
      planCode: m.workspace.id === active.workspace.id ? plan.code : m.workspace.planCode,
    })),
    activeWorkspaceId: active.workspace.id,
    role: active.role,
    workspace: {
      id: active.workspace.id,
      name: active.workspace.name,
      timezone: active.workspace.timezone,
      country: active.workspace.country,
      planCode: plan.code,
    },
    plan: { code: plan.code, name: plan.name, limits: plan.limits, features: plan.features },
    usage,
  });
});

async function overviewPayload(c: AppContext) {
  const db = c.var.db;
  const workspace = c.var.workspace;
  const now = new Date();
  const tz = isValidTimeZone(workspace.timezone) ? workspace.timezone : DEFAULT_TIMEZONE;
  const { start: monthStart } = getMonthRangeUtc(tz, now);

  // Daily message rollup for the overview activity chart (90-day window).
  // Grouping by ordinal `1` avoids PostgreSQL 42803 when `tz` is parameterized.
  const activityDays = activityDayKeys(now, tz, ACTIVITY_WINDOW_DAYS);
  const activitySince = new Date(now.getTime() - (ACTIVITY_WINDOW_DAYS + 2) * 86_400_000);
  const activityPromise = db
    .select({
      day: sql<string>`to_char(${schema.messages.createdAt} AT TIME ZONE ${tz}, 'YYYY-MM-DD')`,
      sent: sql<number>`count(*) filter (where ${schema.messages.direction} = 'outbound' and ${schema.messages.status} in ('sent', 'delivered', 'read'))`,
      delivered: sql<number>`count(*) filter (where ${schema.messages.direction} = 'outbound' and ${schema.messages.status} in ('delivered', 'read'))`,
      replies: sql<number>`count(*) filter (where ${schema.messages.direction} = 'inbound')`,
      failed: sql<number>`count(*) filter (where ${schema.messages.status} = 'failed')`,
    })
    .from(schema.messages)
    .where(and(eq(schema.messages.workspaceId, workspace.id), gte(schema.messages.createdAt, activitySince)))
    .groupBy(sql`1`);

  // Everything in the overview is independent once the workspace is resolved.
  // Run the plan/usage lookups alongside the aggregate/list queries so SSR pays
  // one parallel batch instead of a sequential chain of round trips.
  const countsPromise = db
    .select({
      scheduled: sql<number>`(select count(*) from ${schema.scheduledMessages} where ${schema.scheduledMessages.workspaceId} = ${workspace.id} and ${schema.scheduledMessages.toPhone} is not null and ${schema.scheduledMessages.status} = 'scheduled')`,
      processing: sql<number>`(select count(*) from ${schema.scheduledMessages} where ${schema.scheduledMessages.workspaceId} = ${workspace.id} and ${schema.scheduledMessages.toPhone} is not null and ${schema.scheduledMessages.status} = 'processing')`,
      paused: sql<number>`(select count(*) from ${schema.scheduledMessages} where ${schema.scheduledMessages.workspaceId} = ${workspace.id} and ${schema.scheduledMessages.toPhone} is not null and ${schema.scheduledMessages.status} = 'paused')`,
      failed: sql<number>`(select count(*) from ${schema.scheduledMessages} where ${schema.scheduledMessages.workspaceId} = ${workspace.id} and ${schema.scheduledMessages.toPhone} is not null and ${schema.scheduledMessages.status} = 'failed')`,
      unknown: sql<number>`(select count(*) from ${schema.scheduledMessages} where ${schema.scheduledMessages.workspaceId} = ${workspace.id} and ${schema.scheduledMessages.toPhone} is not null and ${schema.scheduledMessages.status} = 'unknown')`,
      sentThisMonth: sql<number>`(select count(*) from ${schema.messages} where ${schema.messages.workspaceId} = ${workspace.id} and ${schema.messages.direction} = 'outbound' and ${schema.messages.createdAt} >= ${monthStart} and ${schema.messages.status} in ('sent', 'delivered', 'read'))`,
      delivered: sql<number>`(select count(*) from ${schema.messages} where ${schema.messages.workspaceId} = ${workspace.id} and ${schema.messages.direction} = 'outbound' and ${schema.messages.createdAt} >= ${monthStart} and ${schema.messages.status} in ('delivered', 'read'))`,
      read: sql<number>`(select count(*) from ${schema.messages} where ${schema.messages.workspaceId} = ${workspace.id} and ${schema.messages.direction} = 'outbound' and ${schema.messages.createdAt} >= ${monthStart} and ${schema.messages.status} = 'read')`,
      inboundThisMonth: sql<number>`(select count(*) from ${schema.messages} where ${schema.messages.workspaceId} = ${workspace.id} and ${schema.messages.direction} = 'inbound' and ${schema.messages.createdAt} >= ${monthStart})`,
    })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspace.id))
    .limit(1);

  const [plan, usage, accounts, upcoming, countRows, recentMessages, activityRows] = await Promise.all([
    getWorkspacePlan(db, workspace),
    getWorkspaceUsage(db, workspace, now),
    db
      .select({
        id: schema.whatsappAccounts.id,
        label: schema.whatsappAccounts.label,
        phone: schema.whatsappAccounts.phone,
        status: schema.whatsappAccounts.status,
        lastError: schema.whatsappAccounts.lastError,
        deviceJid: schema.whatsappAccounts.deviceJid,
        pacingSeconds: schema.whatsappAccounts.pacingSeconds,
        connectedAt: schema.whatsappAccounts.connectedAt,
        lastSeenAt: schema.whatsappAccounts.lastSeenAt,
      })
      .from(schema.whatsappAccounts)
      .where(and(eq(schema.whatsappAccounts.workspaceId, workspace.id), isNull(schema.whatsappAccounts.archivedAt)))
      .orderBy(schema.whatsappAccounts.createdAt),
    listScheduledView(c, { upcomingOnly: true, limit: 5 }),
    countsPromise,
    db
      .select({
        id: schema.messages.id,
        direction: schema.messages.direction,
        toPhone: schema.messages.toPhone,
        fromPhone: schema.messages.fromPhone,
        body: schema.messages.body,
        kind: schema.messages.kind,
        status: schema.messages.status,
        createdAt: schema.messages.createdAt,
        accountLabel: schema.whatsappAccounts.label,
      })
      .from(schema.messages)
      .leftJoin(schema.whatsappAccounts, eq(schema.whatsappAccounts.id, schema.messages.accountId))
      .where(eq(schema.messages.workspaceId, workspace.id))
      .orderBy(desc(schema.messages.createdAt))
      .limit(8),
    activityPromise,
  ]);
  const stats = countRows[0];
  const activityByDay = new Map(activityRows.map((row) => [row.day, row]));
  const activity = activityDays.map((date) => {
    const row = activityByDay.get(date);
    return {
      date,
      sent: Number(row?.sent ?? 0),
      delivered: Number(row?.delivered ?? 0),
      replies: Number(row?.replies ?? 0),
      failed: Number(row?.failed ?? 0),
    };
  });

  return {
    workspace: {
      id: workspace.id,
      name: workspace.name,
      timezone: workspace.timezone,
      country: workspace.country,
      planCode: plan.code,
    },
    plan: { code: plan.code, name: plan.name, limits: plan.limits },
    usage,
    quota: {
      monthly: {
        used: usage.messagesSent,
        limit: plan.limits.maxMessagesPerMonth,
        remaining: plan.limits.maxMessagesPerMonth == null
          ? null
          : Math.max(0, plan.limits.maxMessagesPerMonth - usage.messagesSent),
      },
      statusPosts: {
        used: usage.statusPostsThisMonth,
        limit: plan.limits.maxStatusPostsPerMonth ?? null,
      },
      groupPosts: {
        used: usage.groupPostsThisMonth,
        limit: plan.limits.maxGroupPostsPerMonth ?? null,
      },
      queued: {
        used: usage.pendingScheduled,
        limit: plan.limits.maxPendingScheduled === undefined ? 25 : plan.limits.maxPendingScheduled,
      },
      accounts: { used: usage.accounts, limit: plan.limits.maxAccounts },
      contacts: { used: usage.contacts, limit: plan.limits.maxContacts },
    },
    counts: {
      accounts: accounts.length,
      connectedAccounts: accounts.filter((a) => a.status === "connected").length,
      scheduled: Number(stats?.scheduled ?? 0),
      processing: Number(stats?.processing ?? 0),
      paused: Number(stats?.paused ?? 0),
      upcoming: upcoming.total,
      failed: Number(stats?.failed ?? 0),
      unknown: Number(stats?.unknown ?? 0),
      sentThisMonth: Number(stats?.sentThisMonth ?? 0),
      delivered: Number(stats?.delivered ?? 0),
      read: Number(stats?.read ?? 0),
      inboundThisMonth: Number(stats?.inboundThisMonth ?? 0),
    },
    accounts,
    upcoming,
    recentMessages,
    activity,
  };
}

const ACTIVITY_WINDOW_DAYS = 90;

function dayKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

function activityDayKeys(now: Date, timeZone: string, count: number): string[] {
  const [year, month, day] = dayKeyInTimeZone(now, timeZone).split("-").map(Number);
  const anchor = Date.UTC(year, month - 1, day);
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    keys.push(new Date(anchor - i * 86_400_000).toISOString().slice(0, 10));
  }
  return keys;
}

app.use("/overview", requireAuth, requireWorkspace);
app.get("/overview/alerts", requireAuth, requireWorkspace, async (c) => {
  const alerts = await c.var.db.select({
    kind: schema.deliveryAlerts.kind,
    count: schema.deliveryAlerts.count,
    startedAt: schema.deliveryAlerts.startedAt,
  }).from(schema.deliveryAlerts)
    .where(and(eq(schema.deliveryAlerts.workspaceId, c.var.workspace.id),
      sql`(${schema.deliveryAlerts.kind} <> 'gateway' OR ${schema.deliveryAlerts.startedAt} < now()-interval '5 minutes')`));
  return c.json({ alerts });
});
app.get("/overview", async (c) => c.json(await overviewPayload(c)));

export default app;
