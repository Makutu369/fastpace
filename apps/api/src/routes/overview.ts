import { and, count, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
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
  const memberships = await db
    .select({ workspace: schema.workspaces, role: schema.memberships.role })
    .from(schema.memberships)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.memberships.workspaceId))
    .where(eq(schema.memberships.userId, user.id))
    .orderBy(schema.memberships.createdAt);

  const requested = c.req.header("x-workspace-id")?.trim();
  const active = (requested && memberships.find((m) => m.workspace.id === requested)) || memberships[0];
  if (!active) throw new Error("No workspace found for this account");

  const plan = await getWorkspacePlan(db, active.workspace);
  const usage = await getWorkspaceUsage(db, active.workspace);
  return c.json({
    user: { id: user.id, name: user.name, email: user.email, emailVerified: !!user.emailVerified, image: user.image ?? null },
    workspaces: memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      timezone: m.workspace.timezone,
      role: m.role,
      planCode: m.workspace.planCode,
    })),
    activeWorkspaceId: active.workspace.id,
    role: active.role,
    workspace: {
      id: active.workspace.id,
      name: active.workspace.name,
      timezone: active.workspace.timezone,
      country: active.workspace.country,
      planCode: active.workspace.planCode,
    },
    plan: { code: plan.code, name: plan.name, limits: plan.limits, features: plan.features },
    usage,
  });
});

async function overviewPayload(c: AppContext) {
  const db = c.var.db;
  const workspace = c.var.workspace;
  const now = new Date();
  const plan = await getWorkspacePlan(db, workspace);
  const usage = await getWorkspaceUsage(db, workspace, now);
  const monthStart = new Date(usage.periodStart);

  const [accounts, upcoming, statusRows, outboundRows, inboundRows, recentMessages] = await Promise.all([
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
    db
      .select({ status: schema.scheduledMessages.status, n: count() })
      .from(schema.scheduledMessages)
      .where(
        and(
          eq(schema.scheduledMessages.workspaceId, workspace.id),
          // Keep Status broadcasts (to_phone IS NULL) out of the regular message counts.
          isNotNull(schema.scheduledMessages.toPhone),
        ),
      )
      .groupBy(schema.scheduledMessages.status),
    db
      .select({ status: schema.messages.status, n: count() })
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.workspaceId, workspace.id),
          eq(schema.messages.direction, "outbound"),
          gte(schema.messages.createdAt, monthStart),
        ),
      )
      .groupBy(schema.messages.status),
    db
      .select({ n: count() })
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.workspaceId, workspace.id),
          eq(schema.messages.direction, "inbound"),
          gte(schema.messages.createdAt, monthStart),
        ),
      ),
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
  ]);

  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.n)]));
  const outboundByStatus = Object.fromEntries(outboundRows.map((r) => [r.status, Number(r.n)]));
  const sentCount = (outboundByStatus.sent ?? 0) + (outboundByStatus.delivered ?? 0) + (outboundByStatus.read ?? 0);

  return {
    workspace: {
      id: workspace.id,
      name: workspace.name,
      timezone: workspace.timezone,
      country: workspace.country,
      planCode: workspace.planCode,
    },
    plan: { code: plan.code, name: plan.name, limits: plan.limits },
    usage,
    quota: {
      monthly: {
        used: usage.messagesSent,
        limit: plan.limits.maxMessagesPerMonth,
        remaining: Math.max(0, plan.limits.maxMessagesPerMonth - usage.messagesSent),
      },
      queued: { used: usage.pendingScheduled, limit: plan.limits.maxPendingScheduled ?? 25 },
      accounts: { used: usage.accounts, limit: plan.limits.maxAccounts },
      contacts: { used: usage.contacts, limit: plan.limits.maxContacts },
    },
    counts: {
      accounts: accounts.length,
      connectedAccounts: accounts.filter((a) => a.status === "connected").length,
      scheduled: byStatus.scheduled ?? 0,
      processing: byStatus.processing ?? 0,
      paused: byStatus.paused ?? 0,
      upcoming: upcoming.total,
      failed: byStatus.failed ?? 0,
      unknown: byStatus.unknown ?? 0,
      sentThisMonth: sentCount,
      delivered: (outboundByStatus.delivered ?? 0) + (outboundByStatus.read ?? 0),
      read: outboundByStatus.read ?? 0,
      inboundThisMonth: Number(inboundRows[0]?.n ?? 0),
    },
    accounts,
    upcoming,
    recentMessages,
  };
}

app.use("/overview", requireAuth, requireWorkspace);
app.get("/overview", async (c) => c.json(await overviewPayload(c)));

export default app;
void inArray;
void sql;
