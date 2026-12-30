import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import {
  DEFAULT_TIMEZONE,
  getMonthRangeUtc,
  type PlanLimits,
} from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";

export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  maxAccounts: 1,
  maxMessagesPerMonth: 50,
  maxContacts: 100,
  maxPendingScheduled: 25,
};

export interface EffectivePlan {
  code: string;
  name: string;
  priceMinor: number;
  currency: string;
  interval: string;
  limits: PlanLimits;
  features: string[];
  isActive: boolean;
}

export async function getPlan(db: Database, code: string): Promise<EffectivePlan | null> {
  const rows = await db.select().from(schema.plans).where(eq(schema.plans.code, code)).limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    code: row.code,
    name: row.name,
    priceMinor: row.priceMinor,
    currency: row.currency,
    interval: row.interval,
    limits: { ...DEFAULT_PLAN_LIMITS, ...row.limits },
    features: row.features ?? [],
    isActive: row.isActive,
  };
}

export async function getWorkspacePlan(db: Database, workspace: { planCode: string }): Promise<EffectivePlan> {
  const plan = await getPlan(db, workspace.planCode);
  if (plan) return plan;
  return {
    code: workspace.planCode || "free",
    name: workspace.planCode || "free",
    priceMinor: 0,
    currency: "USD",
    interval: "monthly",
    limits: { ...DEFAULT_PLAN_LIMITS },
    features: [],
    isActive: true,
  };
}

export interface WorkspaceUsage {
  periodStart: string;
  periodEnd: string;
  messagesSent: number;
  pendingScheduled: number;
  accounts: number;
  contacts: number;
}

export async function getWorkspaceUsage(
  db: Database,
  workspace: { id: string; timezone: string },
  now = new Date(),
): Promise<WorkspaceUsage> {
  const { start, end } = getMonthRangeUtc(workspace.timezone || DEFAULT_TIMEZONE, now);
  // One round-trip instead of four: on serverless databases every extra query
  // adds real latency to authenticated SSR requests.
  const [row] = await db
    .select({
      messagesSent: sql<number>`coalesce((
        select ${schema.usageCounters.messagesSent}
        from ${schema.usageCounters}
        where ${schema.usageCounters.workspaceId} = ${workspace.id}
          and ${schema.usageCounters.periodStart} = ${start}
        limit 1
      ), 0)`,
      pendingScheduled: sql<number>`(
        select count(*)
        from ${schema.scheduledMessages}
        where ${schema.scheduledMessages.workspaceId} = ${workspace.id}
          and ${schema.scheduledMessages.status} in ('scheduled', 'processing', 'paused')
      )`,
      accounts: sql<number>`(
        select count(*)
        from ${schema.whatsappAccounts}
        where ${schema.whatsappAccounts.workspaceId} = ${workspace.id}
          and ${schema.whatsappAccounts.archivedAt} is null
      )`,
      contacts: sql<number>`(
        select count(*)
        from ${schema.contacts}
        where ${schema.contacts.workspaceId} = ${workspace.id}
      )`,
    })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspace.id))
    .limit(1);
  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    messagesSent: Number(row?.messagesSent ?? 0),
    pendingScheduled: Number(row?.pendingScheduled ?? 0),
    accounts: Number(row?.accounts ?? 0),
    contacts: Number(row?.contacts ?? 0),
  };
}

/** Atomically increments the monthly sent counter for the workspace's current calendar month. */
export async function incrementMessagesSent(
  db: Database,
  workspace: { id: string; timezone: string },
  by = 1,
  now = new Date(),
): Promise<void> {
  const { start, end } = getMonthRangeUtc(workspace.timezone || DEFAULT_TIMEZONE, now);
  await db.execute(sql`
    INSERT INTO usage_counters (workspace_id, period_start, period_end, messages_sent)
    VALUES (${workspace.id}::uuid, ${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz, ${by})
    ON CONFLICT (workspace_id, period_start)
    DO UPDATE SET messages_sent = usage_counters.messages_sent + ${by}, updated_at = now()
  `);
}

/** Count of messages sent in the current period (used for quota checks). */
export async function getMonthlySentCount(
  db: Database,
  workspace: { id: string; timezone: string },
  now = new Date(),
): Promise<number> {
  const { start } = getMonthRangeUtc(workspace.timezone || DEFAULT_TIMEZONE, now);
  const rows = await db
    .select({ messagesSent: schema.usageCounters.messagesSent })
    .from(schema.usageCounters)
    .where(and(eq(schema.usageCounters.workspaceId, workspace.id), eq(schema.usageCounters.periodStart, start)))
    .limit(1);
  return rows[0]?.messagesSent ?? 0;
}

export async function countPendingScheduled(db: Database, workspaceId: string): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(schema.scheduledMessages)
    .where(
      and(
        eq(schema.scheduledMessages.workspaceId, workspaceId),
        inArray(schema.scheduledMessages.status, ["scheduled", "processing", "paused"]),
      ),
    );
  return Number(rows[0]?.n ?? 0);
}

export { gte };
