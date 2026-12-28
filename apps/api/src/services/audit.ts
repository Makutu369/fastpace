import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";

export async function logAudit(
  db: Database,
  entry: {
    workspaceId?: string | null;
    actorUserId?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await db.insert(schema.auditLog).values({
      workspaceId: entry.workspaceId ?? null,
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      metadata: entry.metadata ?? null,
    });
  } catch (err) {
    console.error("audit log write failed", entry.action, err);
  }
}
