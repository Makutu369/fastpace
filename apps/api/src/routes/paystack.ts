import { eq, sql } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import { createApp, type AppContext } from "../context";
import { verifyPaystackSignature } from "../crypto";
import { withDb } from "../context";
import { activatePlan, cancelPaystackSubscription, findPaymentByReference, markPaymentFailed, paystackRequest } from "../services/billing";
import { getPlan } from "../services/usage";
import { localizePlanForCountry } from "../services/pricing";
import { renderPaymentReceiptEmail, sendEmail } from "../email";

const app = createApp();
app.use("*", withDb);

async function emailReceiptIfPossible(
  c: AppContext,
  workspaceId: string,
  planCode: string,
  amountMinor: number,
  currency: string,
  reference: string,
  periodEnd: Date,
) {
  try {
    const rows = await c.var.db
      .select({ workspaceName: schema.workspaces.name, email: schema.user.email, name: schema.user.name })
      .from(schema.workspaces)
      .innerJoin(schema.user, eq(schema.user.id, schema.workspaces.ownerId))
      .where(eq(schema.workspaces.id, workspaceId))
      .limit(1);
    const owner = rows[0];
    if (!owner) return;
    const plan = await getPlan(c.var.db, planCode);
    const amountFormatted = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amountMinor / 100);
    const mail = renderPaymentReceiptEmail({
      workspaceName: owner.workspaceName,
      planName: plan?.name ?? planCode,
      amountFormatted,
      reference,
      periodEnd: periodEnd.toISOString().slice(0, 10),
    });
    await sendEmail(c.env, { to: owner.email, ...mail, tags: [{ name: "type", value: "receipt" }] });
  } catch (err) {
    console.warn("receipt email failed", err);
  }
}

app.post("/webhook", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-paystack-signature") ?? null;
  const valid = await verifyPaystackSignature(c.env.PAYSTACK_SECRET_KEY ?? "", rawBody, signature);
  if (!valid) return c.json({ error: "Invalid signature" }, 401);

  let event: { event?: string; data?: any };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const type = event.event || "";
  const data = event.data || {};
  const db = c.var.db;

  try {
    if (type === "charge.success") {
      const reference = String(data.reference || "");
      if (!reference) return c.json({ ok: true, ignored: "missing_reference" });
      let metadata: Record<string, any> = {};
      if (typeof data.metadata === "string") {
        try {
          metadata = JSON.parse(data.metadata);
        } catch {
          metadata = {};
        }
      } else if (data.metadata && typeof data.metadata === "object") {
        metadata = data.metadata;
      }

      const existing = await findPaymentByReference(db, reference);
      let workspaceId: string | null = existing?.workspaceId ?? null;
      let planCode: string | null = existing?.planCode ?? null;
      let renew = false;

      if (!existing) {
        // Recurring subscription charges arrive with a fresh reference. Prefer
        // the saved subscription (current plan), then fall back to metadata.
        const subCode = String(data.subscription_code || data.subscription?.subscription_code || "");
        const customerCode = String(data.customer?.customer_code || data.customer?.customerCode || "");
        let subs: Array<typeof schema.subscriptions.$inferSelect> = [];
        if (subCode) {
          subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.paystackSubscriptionCode, subCode)).limit(1);
        }
        if (!subs[0] && customerCode) {
          subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.paystackCustomerCode, customerCode)).limit(1);
        }
        if (subs[0] && subs[0].planCode !== "free") {
          workspaceId = subs[0].workspaceId;
          planCode = subs[0].planCode;
        }
        if (!workspaceId || !planCode) {
          const metaWorkspace = typeof metadata.workspaceId === "string" ? metadata.workspaceId : null;
          const metaPlan = typeof metadata.planCode === "string" ? metadata.planCode : null;
          if (metaWorkspace && metaPlan) {
            const ws = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, metaWorkspace)).limit(1);
            const plan = await getPlan(db, metaPlan);
            if (ws[0] && plan) {
              workspaceId = metaWorkspace;
              planCode = metaPlan;
            }
          }
        }
        if (!workspaceId || !planCode) {
          console.warn("Paystack charge.success without matching payment, metadata or subscription", reference);
          return c.json({ ok: true, ignored: "unmatched_payment" });
        }
        renew = true;
        const ws = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1);
        const basePlan = await getPlan(db, planCode);
        if (!ws[0] || !basePlan) return c.json({ ok: true, ignored: "unknown_workspace_or_plan" });
        const priced = await localizePlanForCountry(basePlan, ws[0].country);
        const paidAmount = Number(data.amount ?? NaN);
        const paidCurrency = String(data.currency || priced.currency).toUpperCase();
        if (!Number.isFinite(paidAmount) || paidAmount !== priced.priceMinor || paidCurrency !== priced.currency.toUpperCase()) {
          console.error("Paystack renewal amount mismatch", {
            reference,
            expected: { amount: priced.priceMinor, currency: priced.currency },
            got: { amount: data.amount, currency: data.currency },
          });
          return c.json({ ok: true, ignored: "amount_mismatch" });
        }
        await db
          .insert(schema.payments)
          .values({
            workspaceId,
            reference,
            planCode,
            amountMinor: paidAmount,
            currency: paidCurrency,
            status: "pending",
            channel: data.channel ?? null,
          })
          .onConflictDoNothing();
        const payment = await findPaymentByReference(db, reference);
        if (!payment || payment.status === "success") {
          return c.json({ ok: true, duplicate: true });
        }
      }

      if (!workspaceId || !planCode) return c.json({ ok: true, ignored: "missing_context" });
      const payment = await findPaymentByReference(db, reference);
      if (!payment) return c.json({ ok: true, ignored: "missing_payment" });
      if (Number(data.amount) !== payment.amountMinor) {
        console.error("Paystack webhook amount mismatch", { reference, expected: payment.amountMinor, got: data.amount });
        return c.json({ ok: true, ignored: "amount_mismatch" });
      }

      // A fresh checkout on a different paid plan replaces the previous
      // subscription; cancel it so the customer isn't billed twice. Throwing
      // here leaves the payment pending so Paystack retries the webhook.
      if (!renew) {
        const priorSubs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspaceId)).limit(1);
        const prior = priorSubs[0];
        if (
          prior &&
          prior.planCode !== "free" &&
          prior.planCode !== planCode &&
          !prior.cancelAtPeriodEnd &&
          prior.paystackSubscriptionCode &&
          prior.paystackEmailToken
        ) {
          await cancelPaystackSubscription(c.env, prior);
        }
      }

      const activation = await activatePlan(db, {
        workspaceId,
        planCode,
        reference,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        channel: data.channel ?? null,
        paidAt: data.paid_at ? new Date(data.paid_at) : new Date(),
        raw: {
          event: "charge.success",
          id: data.id,
          status: data.status,
          reference,
          channel: data.channel,
          fees: data.fees,
        },
        paystackCustomerCode: data.customer?.customer_code ?? null,
        paystackSubscriptionCode: data.subscription_code ?? data.subscription?.subscription_code ?? null,
        renew,
      });
      if (!activation.alreadyProcessed) {
        await emailReceiptIfPossible(c, workspaceId, planCode, payment.amountMinor, payment.currency, reference, activation.periodEnd);
      }
      return c.json({ ok: true, activated: !activation.alreadyProcessed });
    }

    if (type === "charge.failed" || type === "charge.abandoned") {
      const reference = String(data.reference || "");
      if (reference) await markPaymentFailed(db, reference, { event: type, status: data.status });
      return c.json({ ok: true });
    }

    if (type === "subscription.disable" || type === "subscription.not_renew") {
      const code = String(data.subscription_code || data.code || "");
      if (code) {
        const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.paystackSubscriptionCode, code)).limit(1);
        if (subs[0]) {
          await db
            .update(schema.subscriptions)
            .set({
              cancelAtPeriodEnd: true,
              ...(type === "subscription.disable" ? { status: "canceled" } : {}),
              updatedAt: new Date(),
            })
            .where(eq(schema.subscriptions.id, subs[0].id));
        }
      }
      return c.json({ ok: true });
    }

    if (type === "invoice.payment_failed" || type === "subscription.payment_failed") {
      const code = String(data.subscription?.subscription_code || data.subscription_code || "");
      if (code) {
        await db
          .update(schema.subscriptions)
          .set({ status: "past_due", updatedAt: new Date() })
          .where(eq(schema.subscriptions.paystackSubscriptionCode, code));
      }
      return c.json({ ok: true });
    }

    if (type === "subscription.create") {
      const code = String(data.subscription_code || "");
      const customerCode = String(data.customer?.customer_code || "");
      const email = String(data.customer?.email || data.email || "").toLowerCase();
      let rows: Array<typeof schema.subscriptions.$inferSelect> = [];
      if (customerCode) {
        rows = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.paystackCustomerCode, customerCode)).limit(1);
      }
      if (!rows[0] && email) {
        // The subscription webhook can arrive before we saved the customer
        // code; fall back to the workspace owner's email.
        const owners = await db
          .select({ workspaceId: schema.workspaces.id })
          .from(schema.user)
          .innerJoin(schema.workspaces, eq(schema.workspaces.ownerId, schema.user.id))
          .where(sql`lower(${schema.user.email}) = ${email}`)
          .limit(1);
        if (owners[0]) {
          rows = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, owners[0].workspaceId)).limit(1);
        }
      }
      if (rows[0] && rows[0].planCode !== "free") {
        await db
          .update(schema.subscriptions)
          .set({
            paystackSubscriptionCode: code || rows[0].paystackSubscriptionCode,
            paystackEmailToken: data.email_token ?? rows[0].paystackEmailToken,
            paystackCustomerCode: customerCode || rows[0].paystackCustomerCode,
            updatedAt: new Date(),
          })
          .where(eq(schema.subscriptions.id, rows[0].id));
      }
      return c.json({ ok: true });
    }

    return c.json({ ok: true, ignored: type });
  } catch (err) {
    console.error("Paystack webhook processing failed", type, err);
    return c.json({ error: "Webhook processing failed" }, 500);
  }
});

export default app;
void paystackRequest;
