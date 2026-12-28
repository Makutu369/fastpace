import { and, eq } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import type { Env } from "../env";
import { ApiError } from "../errors";

export interface PaystackResponse<T = any> {
  status: boolean;
  message: string;
  data: T;
}

export async function paystackRequest<T = any>(
  env: Env,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<PaystackResponse<T>> {
  if (!env.PAYSTACK_SECRET_KEY) {
    throw new ApiError(503, "payments_not_configured", "Payments are not configured yet. Add PAYSTACK_SECRET_KEY to enable checkout.");
  }
  const base = (env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/$/, "");
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (err) {
    throw new ApiError(502, "paystack_unreachable", `Could not reach Paystack: ${err instanceof Error ? err.message : String(err)}`);
  }
  let data: PaystackResponse<T> | null = null;
  try {
    data = (await res.json()) as PaystackResponse<T>;
  } catch {
    data = null;
  }
  if (!res.ok || !data) {
    throw new ApiError(502, "paystack_error", data?.message || `Paystack request failed (${res.status})`);
  }
  return data;
}

export function addMonthsUtc(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export interface ActivationInput {
  workspaceId: string;
  planCode: string;
  reference?: string;
  amountMinor?: number;
  currency?: string;
  channel?: string | null;
  paidAt?: Date;
  raw?: Record<string, unknown>;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackEmailToken?: string | null;
  /** For recurring renewals: extend from existing period end instead of now. */
  renew?: boolean;
}

export interface ActivationResult {
  workspaceId: string;
  planCode: string;
  periodStart: Date;
  periodEnd: Date;
  alreadyProcessed: boolean;
}

/**
 * Activates a paid plan for a workspace, records the payment, and updates the
 * subscription period. Idempotent for repeated webhook + verify calls.
 */
export async function activatePlan(
  db: Database,
  input: ActivationInput,
  now = new Date(),
): Promise<ActivationResult> {
  return db.transaction(async (tx) => {
    if (input.reference) {
      const existingPayments = await tx
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.reference, input.reference))
        .limit(1);
      const payment = existingPayments[0];
      if (payment && payment.status === "success") {
        const subRows = await tx
          .select()
          .from(schema.subscriptions)
          .where(eq(schema.subscriptions.workspaceId, payment.workspaceId))
          .limit(1);
        const sub = subRows[0];
        return {
          workspaceId: payment.workspaceId,
          planCode: payment.planCode,
          periodStart: sub?.currentPeriodStart ?? now,
          periodEnd: sub?.currentPeriodEnd ?? now,
          alreadyProcessed: true,
        };
      }
      if (payment) {
        await tx
          .update(schema.payments)
          .set({
            status: "success",
            paidAt: input.paidAt ?? now,
            channel: input.channel ?? payment.channel,
            raw: input.raw ?? payment.raw,
          })
          .where(eq(schema.payments.id, payment.id));
      }
    }

    const existingSubs = await tx
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.workspaceId, input.workspaceId))
      .limit(1);
    const existing = existingSubs[0];

    const base =
      input.renew && existing?.currentPeriodEnd && existing.currentPeriodEnd.getTime() > now.getTime()
        ? existing.currentPeriodEnd
        : now;
    const periodStart = input.renew && existing?.currentPeriodEnd && existing.currentPeriodEnd.getTime() > now.getTime() ? existing.currentPeriodEnd : now;
    const periodEnd = addMonthsUtc(base, 1);

    if (existing) {
      await tx
        .update(schema.subscriptions)
        .set({
          planCode: input.planCode,
          status: "active",
          currentPeriodStart: existing.currentPeriodStart && input.renew ? existing.currentPeriodStart : periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          paystackCustomerCode: input.paystackCustomerCode ?? existing.paystackCustomerCode,
          paystackSubscriptionCode: input.paystackSubscriptionCode ?? existing.paystackSubscriptionCode,
          paystackEmailToken: input.paystackEmailToken ?? existing.paystackEmailToken,
          updatedAt: now,
        })
        .where(eq(schema.subscriptions.id, existing.id));
    } else {
      await tx.insert(schema.subscriptions).values({
        workspaceId: input.workspaceId,
        planCode: input.planCode,
        status: "active",
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        paystackCustomerCode: input.paystackCustomerCode ?? null,
        paystackSubscriptionCode: input.paystackSubscriptionCode ?? null,
        paystackEmailToken: input.paystackEmailToken ?? null,
      });
    }

    await tx
      .update(schema.workspaces)
      .set({ planCode: input.planCode, updatedAt: now })
      .where(eq(schema.workspaces.id, input.workspaceId));

    await tx.insert(schema.auditLog).values({
      workspaceId: input.workspaceId,
      action: "billing.plan_activated",
      targetType: "plan",
      targetId: input.planCode,
      metadata: { reference: input.reference ?? null, amountMinor: input.amountMinor ?? null, renew: !!input.renew },
    });

    return { workspaceId: input.workspaceId, planCode: input.planCode, periodStart, periodEnd, alreadyProcessed: false };
  });
}

export async function setFreePlan(db: Database, workspaceId: string, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const subs = await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspaceId)).limit(1);
    if (subs[0]) {
      await tx
        .update(schema.subscriptions)
        .set({ planCode: "free", status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: null, updatedAt: now })
        .where(eq(schema.subscriptions.id, subs[0].id));
    } else {
      await tx.insert(schema.subscriptions).values({ workspaceId, planCode: "free", status: "active" });
    }
    await tx.update(schema.workspaces).set({ planCode: "free", updatedAt: now }).where(eq(schema.workspaces.id, workspaceId));
    await tx.insert(schema.auditLog).values({
      workspaceId,
      action: "billing.plan_changed",
      targetType: "plan",
      targetId: "free",
    });
  });
}

export async function findPaymentByReference(db: Database, reference: string) {
  const rows = await db.select().from(schema.payments).where(eq(schema.payments.reference, reference)).limit(1);
  return rows[0] ?? null;
}

export async function markPaymentFailed(db: Database, reference: string, raw?: Record<string, unknown>) {
  await db
    .update(schema.payments)
    .set({ status: "failed", raw: raw ?? null })
    .where(and(eq(schema.payments.reference, reference), eq(schema.payments.status, "pending")));
}
