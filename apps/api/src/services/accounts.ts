import { and, eq, inArray } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import { DISCONNECTED_RECHECK_SECONDS } from "@fastpace/shared";

/** Grace window after reconnect during which missed messages are still delivered. */
export const RECONNECT_GRACE_MS = 10 * 60 * 1000;

/**
 * Pauses every scheduled (not-yet-attempted) message for an account. Jobs stay
 * pending so they can be resumed after the account reconnects.
 */
export async function pauseScheduledForAccount(db: Database, accountId: string, reason: string): Promise<number> {
  const paused = await db
    .update(schema.scheduledMessages)
    .set({ status: "paused", failureReason: reason, updatedAt: new Date() })
    .where(and(eq(schema.scheduledMessages.accountId, accountId), eq(schema.scheduledMessages.status, "scheduled")))
    .returning({ id: schema.scheduledMessages.id });
  return paused.length;
}

/**
 * Resumes paused messages after an account reconnects. Messages whose send time
 * passed more than the grace window ago are marked failed instead of being sent
 * late; the rest become due immediately (or at their original time if future).
 */
export async function resumePausedForAccount(
  db: Database,
  accountId: string,
  now = new Date(),
): Promise<{ resumed: number; expired: number }> {
  const cutoff = new Date(now.getTime() - RECONNECT_GRACE_MS);
  return db.transaction(async (tx) => {
    const paused = await tx
      .select({
        id: schema.scheduledMessages.id,
        scheduledFor: schema.scheduledMessages.scheduledFor,
      })
      .from(schema.scheduledMessages)
      .where(and(eq(schema.scheduledMessages.accountId, accountId), eq(schema.scheduledMessages.status, "paused")));

    let resumed = 0;
    let expired = 0;
    for (const row of paused) {
      if (row.scheduledFor.getTime() < cutoff.getTime()) {
        expired += 1;
        await tx
          .update(schema.scheduledMessages)
          .set({
            status: "failed",
            failureCode: "account_disconnected",
            failureReason: "Your WhatsApp number was disconnected at the scheduled time, so this was not sent.",
            updatedAt: now,
          })
          .where(eq(schema.scheduledMessages.id, row.id));
        await tx
          .update(schema.messageJobs)
          .set({
            status: "failed",
            outcome: "not_sent",
            lastErrorCode: "account_disconnected",
            lastError: "Account was disconnected at the scheduled time",
            lockedAt: null,
            lockedBy: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.messageJobs.scheduledMessageId, row.id),
              inArray(schema.messageJobs.status, ["pending", "retry"]),
            ),
          );
      } else {
        resumed += 1;
        await tx
          .update(schema.scheduledMessages)
          .set({ status: "scheduled", failureReason: null, failureCode: null, updatedAt: now })
          .where(eq(schema.scheduledMessages.id, row.id));
        await tx
          .update(schema.messageJobs)
          .set({
            nextAttemptAt: row.scheduledFor.getTime() > now.getTime() ? row.scheduledFor : now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.messageJobs.scheduledMessageId, row.id),
              inArray(schema.messageJobs.status, ["pending", "retry"]),
            ),
          );
      }
    }
    return { resumed, expired };
  });
}

/**
 * Called when a job becomes due for an account that is not connected. Pauses
 * the scheduled message and rechecks again later without consuming retries.
 */
export async function pauseDueJobForDisconnectedAccount(
  db: Database,
  scheduledMessageId: string,
  now = new Date(),
): Promise<void> {
  const recheck = new Date(now.getTime() + DISCONNECTED_RECHECK_SECONDS * 1000);
  await db
    .update(schema.scheduledMessages)
    .set({
      status: "paused",
      failureReason: "Waiting for your WhatsApp number to reconnect.",
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.scheduledMessages.id, scheduledMessageId),
        inArray(schema.scheduledMessages.status, ["scheduled", "processing"]),
      ),
    );
  await db
    .update(schema.messageJobs)
    .set({ nextAttemptAt: recheck, updatedAt: now })
    .where(
      and(
        eq(schema.messageJobs.scheduledMessageId, scheduledMessageId),
        inArray(schema.messageJobs.status, ["pending", "retry"]),
      ),
    );
}
