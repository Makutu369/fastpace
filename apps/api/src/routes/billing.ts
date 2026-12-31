import { and, desc, eq } from "drizzle-orm";
import { checkoutSchema, verifyPaymentSchema, type PlanLimits } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { createApp, parseInput, requireAuth, requireRole, requireWorkspace, type AppContext } from "../context";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { randomToken } from "../crypto";
import { logAudit } from "../services/audit";
import { getPlan, getWorkspacePlan, getWorkspaceUsage } from "../services/usage";
import { localizePlanForCountry, localizePlansForCountry } from "../services/pricing";
import { activatePlan, cancelPaystackSubscription, findPaymentByReference, markPaymentFailed, paystackRequest, setFreePlan } from "../services/billing";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

export async function billingSummary(c: AppContext) {
  const db = c.var.db;
  const workspace = c.var.workspace;
  const plan = await getWorkspacePlan(db, workspace);
  const usage = await getWorkspaceUsage(db, workspace);
  const subs = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspace.id))
    .limit(1);
  const payments = await db
    .select({
      id: schema.payments.id,
      reference: schema.payments.reference,
      planCode: schema.payments.planCode,
      amountMinor: schema.payments.amountMinor,
      currency: schema.payments.currency,
      status: schema.payments.status,
      channel: schema.payments.channel,
      paidAt: schema.payments.paidAt,
      createdAt: schema.payments.createdAt,
    })
    .from(schema.payments)
    .where(eq(schema.payments.workspaceId, workspace.id))
    .orderBy(desc(schema.payments.createdAt))
    .limit(20);
  const allPlans = await db
    .select()
    .from(schema.plans)
    .where(and(eq(schema.plans.isActive, true), eq(schema.plans.isPublic, true)))
    .orderBy(schema.plans.sortOrder);
  const pricedPlans = await localizePlansForCountry(allPlans, workspace.country);
  const pricedPlan = pricedPlans.find((p) => p.code === plan.code) ?? plan;
  const limits: PlanLimits = plan.limits;
  return c.json({
    plan: {
      code: plan.code,
      name: plan.name,
      priceMinor: pricedPlan.priceMinor,
      currency: pricedPlan.currency,
      interval: plan.interval,
      limits,
      features: plan.features,
    },
    subscription: subs[0]
      ? {
          planCode: subs[0].planCode,
          status: subs[0].status,
          currentPeriodStart: subs[0].currentPeriodStart,
          currentPeriodEnd: subs[0].currentPeriodEnd,
          cancelAtPeriodEnd: subs[0].cancelAtPeriodEnd,
          recurring: !!subs[0].paystackSubscriptionCode,
        }
      : null,
    usage,
    quota: {
      messages: { used: usage.messagesSent, limit: limits.maxMessagesPerMonth },
      statusPosts: {
        used: usage.statusPostsThisMonth,
        limit: limits.maxStatusPostsPerMonth ?? null,
      },
      groupPosts: {
        used: usage.groupPostsThisMonth,
        limit: limits.maxGroupPostsPerMonth ?? null,
      },
      accounts: { used: usage.accounts, limit: limits.maxAccounts },
      contacts: { used: usage.contacts, limit: limits.maxContacts },
      queued: {
        used: usage.pendingScheduled,
        limit: limits.maxPendingScheduled === undefined ? 25 : limits.maxPendingScheduled,
      },
    },
    payments,
    plans: pricedPlans.map((p) => ({
      code: p.code,
      name: p.name,
      description: p.description,
      priceMinor: p.priceMinor,
      currency: p.currency,
      interval: p.interval,
      limits: p.limits,
      features: p.features ?? [],
    })),
    paystackConfigured: !!c.env.PAYSTACK_SECRET_KEY,
  });
}

app.get("/billing", async (c) => billingSummary(c));

app.post("/billing/checkout", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const body = parseInput(checkoutSchema, await c.req.json().catch(() => ({})));
  const db = c.var.db;
  const workspace = c.var.workspace;
  const basePlan = await getPlan(db, body.planCode);
  if (!basePlan || !basePlan.isActive) throw notFound("That plan is not available.", "plan_not_found");
  const plan = await localizePlanForCountry(basePlan, workspace.country);
  if (plan.code === workspace.planCode) throw conflict("You're already on this plan.", "already_on_plan");

  if (plan.priceMinor === 0) {
    const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspace.id)).limit(1);
    const sub = subs[0];
    if (sub?.paystackSubscriptionCode && sub.paystackEmailToken && !sub.cancelAtPeriodEnd) {
      try {
        await cancelPaystackSubscription(c.env, sub);
      } catch (err) {
        console.warn("Could not disable Paystack subscription while downgrading", err);
        throw new ApiError(502, "paystack_error", "Could not cancel your Paystack renewal right now. Please try again.");
      }
    }
    await setFreePlan(db, workspace.id);
    await logAudit(db, {
      workspaceId: workspace.id,
      actorUserId: c.var.user.id,
      action: "billing.downgraded_to_free",
    });
    return c.json({ free: true, planCode: "free" });
  }

  if (!c.env.PAYSTACK_SECRET_KEY) {
    throw new ApiError(503, "payments_not_configured", "Card and transfer payments are not switched on yet. Add PAYSTACK_SECRET_KEY to enable checkout.");
  }

  const appOrigin = new URL(c.env.BETTER_AUTH_URL || c.env.APP_URL || "http://localhost:5173").origin;
  const callbackUrl = `${appOrigin}/app/billing`;
  const reference = `fp_${randomToken(10)}`;
  await db.insert(schema.payments).values({
    workspaceId: workspace.id,
    reference,
    planCode: plan.code,
    amountMinor: plan.priceMinor,
    currency: plan.currency,
    status: "pending",
  });

  try {
    // Paystack subscription checkout requires the Card channel, which many
    // Ghanaian accounts don't have enabled yet. Use one-time checkout by
    // default so mobile money / bank transfer work; set PAYSTACK_SUBSCRIPTIONS
    // to "true" after enabling Card to turn on auto-renewing subscriptions.
    const subscriptionsEnabled = (c.env.PAYSTACK_SUBSCRIPTIONS || "").toLowerCase() === "true";
    const planParam = subscriptionsEnabled ? await ensurePaystackPlanCode(c, basePlan, plan) : {};
    const init = await paystackRequest(c.env, "/transaction/initialize", {
      method: "POST",
      body: {
        email: c.var.user.email,
        amount: plan.priceMinor,
        currency: plan.currency,
        reference,
        callback_url: callbackUrl,
        metadata: { workspaceId: workspace.id, planCode: plan.code, workspaceName: workspace.name },
        ...planParam,
      },
    });
    await db.update(schema.payments).set({ raw: { init: init.data } }).where(eq(schema.payments.reference, reference));
    await logAudit(db, {
      workspaceId: workspace.id,
      actorUserId: c.var.user.id,
      action: "billing.checkout_started",
      targetType: "plan",
      targetId: plan.code,
      metadata: { reference },
    });
    return c.json({
      authorizationUrl: init.data.authorization_url,
      accessCode: init.data.access_code,
      reference,
      planCode: plan.code,
    });
  } catch (err) {
    await markPaymentFailed(db, reference);
    throw err;
  }
});

interface CheckoutPlan {
  code: string;
  name: string;
  priceMinor: number;
  currency: string;
  interval: string;
}

interface PaystackPlan {
  plan_code: string;
  name: string;
  amount: number;
  interval: string;
  currency: string;
}

/**
 * Finds (or creates) the matching Paystack plan so checkout turns into an
 * auto-renewing subscription. Falls back to a one-time payment if Paystack
 * rejects plan provisioning (e.g. currency not enabled on the account).
 */
async function ensurePaystackPlanCode(
  c: AppContext,
  basePlan: CheckoutPlan,
  plan: CheckoutPlan,
): Promise<{ plan?: string }> {
  const db = c.var.db;
  const sameCurrency = plan.currency.toUpperCase() === basePlan.currency.toUpperCase();
  if (sameCurrency) {
    const rows = await db.select({ code: schema.plans.paystackPlanCode }).from(schema.plans).where(eq(schema.plans.code, basePlan.code)).limit(1);
    if (rows[0]?.code) return { plan: rows[0].code };
  }
  const planName = `PaceSend ${basePlan.name} (${plan.currency.toUpperCase()})`;
  try {
    const list = await paystackRequest<PaystackPlan[]>(c.env, "/plan");
    const matching = (list.data ?? []).find(
      (p) =>
        p.name === planName &&
        Number(p.amount) === plan.priceMinor &&
        String(p.currency ?? "").toUpperCase() === plan.currency.toUpperCase() &&
        p.interval === plan.interval,
    );
    let code = matching?.plan_code;
    if (!code) {
      const created = await paystackRequest<{ plan_code?: string }>(c.env, "/plan", {
        method: "POST",
        body: {
          name: planName,
          amount: plan.priceMinor,
          interval: plan.interval,
          currency: plan.currency.toUpperCase(),
        },
      });
      code = created.data?.plan_code;
    }
    if (!code) return {};
    if (sameCurrency) {
      await db.update(schema.plans).set({ paystackPlanCode: code }).where(eq(schema.plans.code, basePlan.code));
    }
    return { plan: code };
  } catch (err) {
    console.warn("Could not set up recurring Paystack plan; using one-time checkout", err);
    return {};
  }
}

/** Server-side verification of a Paystack transaction after redirect. */
export async function verifyPaystackReference(c: AppContext, reference: string) {
  const db = c.var.db;
  const workspace = c.var.workspace;
  const payment = await findPaymentByReference(db, reference);
  if (!payment || payment.workspaceId !== workspace.id) throw notFound("Payment not found", "payment_not_found");
  if (payment.status === "success") return { status: "success", activated: false };

  const verify = await paystackRequest(c.env, `/transaction/verify/${encodeURIComponent(reference)}`);
  const d = verify.data ?? {};
  const status = String(d.status || "").toLowerCase();

  if (status === "success") {
    if (Number(d.amount) !== payment.amountMinor) {
      console.error("Paystack amount mismatch", { reference, expected: payment.amountMinor, got: d.amount });
      throw badRequest("The payment amount did not match the plan price. Contact support with your reference.", "amount_mismatch");
    }
    const priorSubs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspace.id)).limit(1);
    const prior = priorSubs[0];
    if (
      prior &&
      prior.planCode !== "free" &&
      prior.planCode !== payment.planCode &&
      !prior.cancelAtPeriodEnd &&
      prior.paystackSubscriptionCode &&
      prior.paystackEmailToken
    ) {
      try {
        await cancelPaystackSubscription(c.env, prior);
      } catch (err) {
        console.warn("Could not stop previous Paystack subscription during plan change", err);
        throw new ApiError(502, "paystack_error", "Your payment succeeded, but we couldn't stop your previous plan's renewal. Please try again in a moment.");
      }
    }
    const activation = await activatePlan(db, {
      workspaceId: workspace.id,
      planCode: payment.planCode,
      reference,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      channel: d.channel ?? null,
      paidAt: d.paid_at ? new Date(d.paid_at) : new Date(),
      raw: { verify: { id: d.id, status: d.status, reference: d.reference, channel: d.channel, fees: d.fees } },
      paystackCustomerCode: d.customer?.customer_code ?? null,
    });
    if (!activation.alreadyProcessed) {
      await sendReceiptEmail(c, workspace, payment.planCode, payment.amountMinor, payment.currency, reference, activation.periodEnd);
    }
    return { status: "success", activated: !activation.alreadyProcessed };
  }

  if (status === "failed" || status === "abandoned" || status === "reversed") {
    await markPaymentFailed(db, reference, { verify: { status } });
    return { status };
  }
  return { status: status || "pending", activated: false };
}

export async function sendReceiptEmail(
  c: AppContext,
  workspace: { id: string; name: string },
  planCode: string,
  amountMinor: number,
  currency: string,
  reference: string,
  periodEnd: Date,
) {
  const { sendEmail, renderPaymentReceiptEmail } = await import("../email");
  const plan = await getPlan(c.var.db, planCode);
  const amountFormatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
  const mail = renderPaymentReceiptEmail({
    workspaceName: workspace.name,
    planName: plan?.name ?? planCode,
    amountFormatted,
    reference,
    periodEnd: periodEnd.toISOString().slice(0, 10),
  });
  await sendEmail(c.env, { to: c.var.user.email, ...mail, tags: [{ name: "type", value: "receipt" }] });
}

app.post("/billing/verify", async (c) => {
  const body = parseInput(verifyPaymentSchema, await c.req.json().catch(() => ({})));
  const result = await verifyPaystackReference(c, body.reference);
  return c.json({ ...result, billing: await billingSummary(c).then((r) => r.json()) });
});

app.post("/billing/cancel", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const db = c.var.db;
  const workspace = c.var.workspace;
  if (workspace.planCode === "free") throw conflict("You're on the free plan — there's nothing to cancel.", "not_subscribed");
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspace.id)).limit(1);
  const sub = subs[0];
  if (!sub) throw notFound("Subscription not found", "subscription_not_found");
  if (sub.cancelAtPeriodEnd) {
    return c.json({ subscription: { cancelAtPeriodEnd: true, currentPeriodEnd: sub.currentPeriodEnd }, alreadyScheduled: true });
  }
  if (sub.paystackSubscriptionCode && sub.paystackEmailToken) {
    try {
      await paystackRequest(c.env, "/subscription/disable", {
        method: "POST",
        body: { code: sub.paystackSubscriptionCode, token: sub.paystackEmailToken },
      });
    } catch (err) {
      console.warn("Paystack subscription disable failed", err);
      throw new ApiError(502, "paystack_error", "Could not reach Paystack to cancel the renewal. Please try again.");
    }
  }
  const [updated] = await db
    .update(schema.subscriptions)
    .set({ cancelAtPeriodEnd: true, updatedAt: new Date() })
    .where(eq(schema.subscriptions.id, sub.id))
    .returning();
  await logAudit(db, {
    workspaceId: workspace.id,
    actorUserId: c.var.user.id,
    action: "billing.canceled_renewal",
    targetType: "plan",
    targetId: workspace.planCode,
  });
  return c.json({
    subscription: {
      cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
      currentPeriodEnd: updated.currentPeriodEnd,
    },
  });
});

export default app;
