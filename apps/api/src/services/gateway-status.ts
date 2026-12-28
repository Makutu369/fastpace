import { and, eq } from "drizzle-orm";
import { normalizeGatewayStatus, accountStatusLabel } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import { pauseScheduledForAccount, resumePausedForAccount } from "./accounts";

export interface GatewayStatusMeta {
  lastError?: string | null;
  deviceJid?: string | null;
  source: string;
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
  const rows = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.id, accountId)).limit(1);
  const account = rows[0];
  if (!account) return null;
  if (account.archivedAt) return { account, paused: 0, resumed: 0, expired: 0 };

  const status = normalizeGatewayStatus(rawStatus);
  const wasConnected = account.status === "connected";
  const isConnected = status === "connected";
  const connectedAt = isConnected ? (wasConnected && account.connectedAt ? account.connectedAt : now) : account.connectedAt;
  const lastError = isConnected
    ? null
    : (meta.lastError?.trim() || (wasConnected || !account.lastError ? null : account.lastError));

  const [updated] = await db
    .update(schema.whatsappAccounts)
    .set({
      status,
      lastError: lastError ?? (isConnected ? null : account.lastError),
      deviceJid: meta.deviceJid || account.deviceJid,
      lastSeenAt: now,
      connectedAt,
      updatedAt: now,
    })
    .where(eq(schema.whatsappAccounts.id, accountId))
    .returning();

  let paused = 0;
  let resumed = 0;
  let expired = 0;
  if (isConnected) {
    const result = await resumePausedForAccount(db, accountId, now);
    resumed = result.resumed;
    expired = result.expired;
  } else if (status !== "pairing") {
    paused = await pauseScheduledForAccount(
      db,
      accountId,
      `Your WhatsApp number is ${accountStatusLabel(status).toLowerCase()}. Reconnect it to resume sending.`,
    );
  }
  return { account: updated, paused, resumed, expired };
}
