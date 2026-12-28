import { and, eq } from "drizzle-orm";
import { DEFAULT_TIMEZONE } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";

function workspaceNameFor(user: { name?: string | null; email: string }): string {
  const name = (user.name || "").trim();
  if (name) return `${name.split(/\s+/)[0]}'s workspace`;
  const prefix = user.email.split("@")[0] || "My";
  return `${prefix.charAt(0).toUpperCase()}${prefix.slice(1)}'s workspace`;
}

/**
 * Idempotently creates a personal workspace, owner membership and free
 * subscription for a newly registered user.
 */
export async function provisionWorkspaceForUser(
  db: Database,
  user: { id: string; name?: string | null; email: string },
): Promise<{ workspaceId: string }> {
  const existing = await db
    .select({ workspaceId: schema.memberships.workspaceId })
    .from(schema.memberships)
    .where(eq(schema.memberships.userId, user.id))
    .limit(1);
  if (existing[0]) return { workspaceId: existing[0].workspaceId };

  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(schema.workspaces)
      .values({
        name: workspaceNameFor(user),
        timezone: DEFAULT_TIMEZONE,
        ownerId: user.id,
        planCode: "free",
        country: "NG",
      })
      .returning();
    await tx.insert(schema.memberships).values({
      workspaceId: workspace.id,
      userId: user.id,
      role: "owner",
    });
    await tx
      .insert(schema.subscriptions)
      .values({
        workspaceId: workspace.id,
        planCode: "free",
        status: "active",
        currentPeriodStart: new Date(),
        currentPeriodEnd: null,
      })
      .onConflictDoNothing();
    return { workspaceId: workspace.id };
  });
}

/** Ensures a user has at least one workspace (heals users created before hooks existed). */
export async function ensureUserWorkspace(
  db: Database,
  user: { id: string; name?: string | null; email: string },
): Promise<void> {
  const rows = await db
    .select({ id: schema.memberships.id })
    .from(schema.memberships)
    .where(eq(schema.memberships.userId, user.id))
    .limit(1);
  if (!rows[0]) await provisionWorkspaceForUser(db, user);
}

export async function getMembership(db: Database, workspaceId: string, userId: string) {
  const rows = await db
    .select()
    .from(schema.memberships)
    .where(and(eq(schema.memberships.workspaceId, workspaceId), eq(schema.memberships.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}
