import { and, eq } from "drizzle-orm";
import {
  jidToPhone,
  normalizePhone,
  isOptOutMessage,
  RECEIPT_RANK,
  type MessageStatus,
} from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import { createApp, withDb } from "../context";
import { verifyGatewaySignature } from "../crypto";
import { applyGatewayStatus } from "../services/gateway-status";
import { markContactOptedOut } from "../services/contacts";
import { getWorkspacePlan, getWorkspaceUsage } from "../services/usage";
import { logAudit } from "../services/audit";

const app = createApp();
app.use("*", withDb);

type AccountRow = typeof schema.whatsappAccounts.$inferSelect;

async function handleReceipt(db: Database, account: AccountRow, payload: Record<string, any>) {
  const ids: string[] = Array.isArray(payload.message_ids)
    ? payload.message_ids.filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
    : [];
  const receiptType = String(payload.receipt_type || "").toLowerCase();
  const rank = receiptType === "delivered" ? 2 : receiptType === "read" || receiptType === "played" ? 3 : 0;
  if (!rank || ids.length === 0) return;
  const occurredAt = payload.receipt_ts ? new Date(payload.receipt_ts) : new Date();
  const now = new Date();

  for (const waId of ids) {
    const rows = await db
      .select()
      .from(schema.messages)
      .where(and(eq(schema.messages.workspaceId, account.workspaceId), eq(schema.messages.waMessageId, waId)))
      .limit(1);
    const message = rows[0];
    if (!message) continue;
    const currentRank = RECEIPT_RANK[message.status] ?? 0;
    if (rank > currentRank) {
      const nextStatus: MessageStatus = rank === 3 ? "read" : "delivered";
      await db
        .update(schema.messages)
        .set({
          status: nextStatus,
          deliveredAt: message.deliveredAt ?? occurredAt,
          readAt: rank === 3 ? (message.readAt ?? occurredAt) : message.readAt,
          updatedAt: now,
        })
        .where(eq(schema.messages.id, message.id));
    }
    await db.insert(schema.messageEvents).values({
      workspaceId: account.workspaceId,
      messageId: message.id,
      type: `receipt.${receiptType}`,
      payload: { waMessageId: waId, receiptType, receiptTs: payload.receipt_ts ?? null },
      occurredAt: Number.isNaN(occurredAt.getTime()) ? now : occurredAt,
    });
  }
}

async function handleInbound(db: Database, account: AccountRow, payload: Record<string, any>) {
  if (payload.is_group === true || payload.is_from_me === true) return;
  const waId = typeof payload.message_id === "string" ? payload.message_id : "";
  const fromPhoneRaw = jidToPhone(typeof payload.sender_jid === "string" ? payload.sender_jid : null);
  if (!waId || !fromPhoneRaw) return;
  const fromPhone = fromPhoneRaw;
  const text = typeof payload.text === "string" && payload.text.trim() ? payload.text.trim().slice(0, 4000) : null;
  const parsedTs = payload.timestamp ? new Date(payload.timestamp) : new Date();
  const receivedAt = Number.isNaN(parsedTs.getTime()) ? new Date() : parsedTs;
  const businessPhone = account.phone || jidToPhone(account.deviceJid) || "";
  const now = new Date();

  const inserted = await db
    .insert(schema.messages)
    .values({
      workspaceId: account.workspaceId,
      accountId: account.id,
      direction: "inbound",
      toPhone: businessPhone || "business",
      fromPhone,
      waMessageId: waId,
      kind: "text",
      body: text,
      status: "received",
      receivedAt,
    })
    .onConflictDoNothing()
    .returning({ id: schema.messages.id });
  if (!inserted[0]) return; // Duplicate delivery of an inbound message.

  if (text && isOptOutMessage(text)) {
    const result = await markContactOptedOut(db, account.workspaceId, fromPhone, "Replied with an opt-out keyword on WhatsApp", "inbound_message");
    await logAudit(db, {
      workspaceId: account.workspaceId,
      actorUserId: null,
      action: "contact.opted_out",
      targetType: "contact",
      targetId: result.contact?.id ?? null,
      metadata: { phone: fromPhone, source: "inbound_message", canceledScheduled: result.canceled },
    });
    return;
  }

  // Record implied consent for people who message the business first, when the
  // contact does not exist yet and the plan has room.
  const existing = await db
    .select({ id: schema.contacts.id, optedOut: schema.contacts.optedOut })
    .from(schema.contacts)
    .where(and(eq(schema.contacts.workspaceId, account.workspaceId), eq(schema.contacts.phone, fromPhone)))
    .limit(1);
  if (existing[0]) return;

  const workspaceRows = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, account.workspaceId)).limit(1);
  const workspace = workspaceRows[0];
  if (!workspace) return;
  const [plan, usage] = await Promise.all([getWorkspacePlan(db, workspace), getWorkspaceUsage(db, workspace, now)]);
  if (usage.contacts >= plan.limits.maxContacts) return;

  const pushName = typeof payload.push_name === "string" ? payload.push_name.trim().slice(0, 120) : "";
  await db
    .insert(schema.contacts)
    .values({
      workspaceId: account.workspaceId,
      phone: fromPhone,
      name: pushName || null,
      consentSource: "Messaged us first on WhatsApp",
    })
    .onConflictDoNothing();
}

app.post("/events", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-wa-signature") ?? null;
  const secret = c.env.GATEWAY_WEBHOOK_SECRET ?? "";
  const valid = await verifyGatewaySignature(secret, rawBody, signature);
  if (!valid) return c.json({ error: "Invalid signature" }, 401);

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const event = String(payload.event || c.req.header("x-wa-event") || "");
  const tenantId = String(payload.tenant_id || c.req.header("x-wa-tenant-id") || "");
  const eventId = typeof payload.event_id === "string" && payload.event_id ? payload.event_id : null;
  const db = c.var.db;

  // Dedupe events that carry an event_id (receipts, session status).
  if (eventId) {
    const inserted = await db
      .insert(schema.gatewayEvents)
      .values({ id: eventId, type: event, tenantId, payload })
      .onConflictDoNothing()
      .returning({ id: schema.gatewayEvents.id });
    if (!inserted[0]) return c.json({ ok: true, duplicate: true });
  }

  const accountRows = await db
    .select()
    .from(schema.whatsappAccounts)
    .where(eq(schema.whatsappAccounts.gatewayTenantId, tenantId))
    .limit(1);
  const account = accountRows[0];
  if (!account) return c.json({ ok: true, ignored: "unknown_tenant" });

  try {
    if (event === "session.status") {
      await applyGatewayStatus(db, account.id, String(payload.status || "disconnected"), {
        lastError: typeof payload.last_error === "string" ? payload.last_error : null,
        deviceJid: typeof payload.device_jid === "string" ? payload.device_jid : null,
        source: "webhook",
      });
    } else if (event === "message.receipt") {
      await handleReceipt(db, account, payload);
    } else if (event === "message.received") {
      await handleInbound(db, account, payload);
      // Inbound messages are deduped by message_id; record them for observability.
      await db
        .insert(schema.gatewayEvents)
        .values({ id: `recv_${account.id}_${payload.message_id ?? crypto.randomUUID()}`, type: "message.received", tenantId, payload })
        .onConflictDoNothing();
    }
    if (eventId) {
      await db.update(schema.gatewayEvents).set({ processedAt: new Date() }).where(eq(schema.gatewayEvents.id, eventId));
    }
    return c.json({ ok: true });
  } catch (err) {
    // Undo the dedupe marker so the gateway's retry can be processed again.
    if (eventId) {
      await db.delete(schema.gatewayEvents).where(eq(schema.gatewayEvents.id, eventId)).catch(() => {});
    }
    console.error("Gateway webhook processing failed", event, err);
    return c.json({ error: "Webhook processing failed" }, 500);
  }
});

export default app;
void normalizePhone;
