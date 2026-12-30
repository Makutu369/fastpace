import { eq } from "drizzle-orm";
import { normalizeGatewayStatus, accountStatusLabel } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import { pauseScheduledForAccount, resumePausedForAccount } from "./accounts";

export interface GatewayStatusMeta {
  lastError?: string | null;
  deviceJid?: string | null;
  source: string;
  occurredAt?: Date;
}

/**
 * Applies a gateway session status to an account and keeps scheduled messages
 * consistent: disconnecting pauses pending messages, reconnecting resumes them
 * (with a grace window for messages whose time passed while offline).
 */
export async function applyGatewayStatus(
  db: Database,
  accountId: string,
  rawStatus: string,
  meta: GatewayStatusMeta,
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(schema.whatsappAccounts)
      .where(eq(schema.whatsappAccounts.id, accountId)).limit(1).for("update");
    const account = rows[0];
    if (!account) return null;
    // A retried disconnect must not undo a more recent reconnect.
    if (meta.occurredAt && account.lastGatewayEventAt && meta.occurredAt <= account.lastGatewayEventAt) {
      return { account, paused: 0, resumed: 0, expired: 0 };
    }
    const manuallyPaused = account.status === "paused" && account.lastError === "Sending paused by you";
    if (account.archivedAt || (manuallyPaused && meta.source !== "manual_disconnect")) {
      return { account, paused: 0, resumed: 0, expired: 0 };
    }

    const status = normalizeGatewayStatus(rawStatus);
    const wasConnected = account.status === "connected";
    const isConnected = status === "connected";
    const connectedAt = isConnected ? (wasConnected && account.connectedAt ? account.connectedAt : now) : account.connectedAt;
    const lastError = isConnected
      ? null
      : (meta.lastError?.trim() || (wasConnected || !account.lastError ? null : account.lastError));

    const [updated] = await tx
      .update(schema.whatsappAccounts)
      .set({
        status,
        lastError: lastError ?? (isConnected ? null : account.lastError),
        deviceJid: meta.deviceJid || account.deviceJid,
        lastSeenAt: now,
        lastGatewayEventAt: meta.occurredAt ?? now,
        connectedAt,
        updatedAt: now,
      })
      .where(eq(schema.whatsappAccounts.id, accountId))
      .returning();

    let paused = 0;
    let resumed = 0;
    let expired = 0;
    if (isConnected) {
      const result = await resumePausedForAccount(tx, accountId, now);
      resumed = result.resumed;
      expired = result.expired;
    } else if (status !== "pairing") {
      paused = await pauseScheduledForAccount(
        tx,
        accountId,
        `Your WhatsApp number is ${accountStatusLabel(status).toLowerCase()}. Reconnect it to resume sending.`,
      );
    }
    return { account: updated, paused, resumed, expired };
  });
}
