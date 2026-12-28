import { and, eq, inArray, sql } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import type { ContactRow } from "../context";

/**
 * Cancels every not-yet-sent scheduled message to a phone number in a
 * workspace. Used when a contact opts out so we stop queuing messages to them.
 */
export async function cancelPendingForPhone(
  db: Database,
  workspaceId: string,
  phone: string,
  reason: string,
  code = "recipient_opted_out",
): Promise<number> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const pending = await tx
      .select({ id: schema.scheduledMessages.id })
      .from(schema.scheduledMessages)
      .where(
        and(
          eq(schema.scheduledMessages.workspaceId, workspaceId),
          eq(schema.scheduledMessages.toPhone, phone),
          inArray(schema.scheduledMessages.status, ["scheduled", "paused"]),
        ),
      );
    if (!pending.length) return 0;
    const ids = pending.map((p) => p.id);
    await tx
      .update(schema.scheduledMessages)
      .set({ status: "canceled", canceledAt: now, failureReason: reason, failureCode: code, updatedAt: now })
      .where(inArray(schema.scheduledMessages.id, ids));
    await tx
      .update(schema.messageJobs)
      .set({ status: "canceled", lastError: reason, lastErrorCode: code, updatedAt: now })
      .where(and(inArray(schema.messageJobs.scheduledMessageId, ids), inArray(schema.messageJobs.status, ["pending", "retry"])));
    return ids.length;
  });
}

/** Marks a contact as opted out (idempotent) and cancels queued messages to them. */
export async function markContactOptedOut(
  db: Database,
  workspaceId: string,
  phone: string,
  reason: string,
  source: "manual" | "inbound_message" = "manual",
): Promise<{ contact: ContactRow | null; canceled: number }> {
  const now = new Date();
  const rows = await db
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.workspaceId, workspaceId), eq(schema.contacts.phone, phone)))
    .limit(1);
  let contact = rows[0] ?? null;
  if (contact) {
    if (!contact.optedOut) {
      const [updated] = await db
        .update(schema.contacts)
        .set({ optedOut: true, optedOutAt: now, optOutReason: reason, updatedAt: now })
        .where(eq(schema.contacts.id, contact.id))
        .returning();
      contact = updated;
    }
  } else if (source === "inbound_message") {
    const [inserted] = await db
      .insert(schema.contacts)
      .values({
        workspaceId,
        phone,
        consentSource: "Messaged us on WhatsApp first",
        optedOut: true,
        optedOutAt: now,
        optOutReason: reason,
      })
      .onConflictDoNothing()
      .returning();
    contact = inserted ?? null;
  }
  const canceled = await cancelPendingForPhone(
    db,
    workspaceId,
    phone,
    "Recipient opted out of WhatsApp messages",
    "recipient_opted_out",
  );
  void sql;
  return { contact, canceled };
}
