import { and, eq } from "drizzle-orm";
import {
  DEFAULT_COUNTRY,
  DEFAULT_TIMEZONE,
  countryForTimeZone,
  isValidTimeZone,
  timeZoneForCountry,
} from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import type { RequestLocation } from "../location";

function workspaceNameFor(user: { name?: string | null; email: string }): string {
  const name = (user.name || "").trim();
  if (name) return `${name.split(/\s+/)[0]}'s workspace`;
  const prefix = user.email.split("@")[0] || "My";
  return `${prefix.charAt(0).toUpperCase()}${prefix.slice(1)}'s workspace`;
}

function resolveWorkspaceLocation(location?: RequestLocation | null): {
  country: string;
  timezone: string;
} {
  const timezone =
    location?.timezone && isValidTimeZone(location.timezone)
      ? location.timezone
      : (location?.country ? timeZoneForCountry(location.country) : undefined) ?? DEFAULT_TIMEZONE;
  const rawCountry = location?.country?.trim().toUpperCase();
  const country =
    (rawCountry && /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null) ??
    countryForTimeZone(timezone) ??
    DEFAULT_COUNTRY;
  return { country, timezone };
}

/**
 * Idempotently creates a personal workspace, owner membership and free
 * subscription for a newly registered user. The country and timezone default
 * to the visitor's IP-derived location when available.
 */
export async function provisionWorkspaceForUser(
  db: Database,
  user: { id: string; name?: string | null; email: string },
  location?: RequestLocation | null,
): Promise<{ workspaceId: string }> {
  const existing = await db
    .select({ workspaceId: schema.memberships.workspaceId })
    .from(schema.memberships)
    .where(eq(schema.memberships.userId, user.id))
    .limit(1);
  if (existing[0]) return { workspaceId: existing[0].workspaceId };

  const { country, timezone } = resolveWorkspaceLocation(location);

  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(schema.workspaces)
      .values({
        name: workspaceNameFor(user),
        timezone,
        ownerId: user.id,
        planCode: "free",
        country,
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

/**
 * Ensures a user has at least one workspace (heals users created before hooks
 * existed). Location is only set at creation time, except workspaces still on
 * the old untouched NG/Africa/Lagos defaults, which are corrected once.
 */
export async function ensureUserWorkspace(
  db: Database,
  user: { id: string; name?: string | null; email: string },
  resolveLocation?: () => Promise<RequestLocation | null>,
): Promise<void> {
  const rows = await db
    .select({
      workspaceId: schema.memberships.workspaceId,
      timezone: schema.workspaces.timezone,
      country: schema.workspaces.country,
    })
    .from(schema.memberships)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.memberships.workspaceId))
    .where(eq(schema.memberships.userId, user.id))
    .limit(1);
  const existing = rows[0];
  if (!existing) {
    await provisionWorkspaceForUser(db, user, resolveLocation ? await resolveLocation() : null);
    return;
  }

  const isLegacyDefault = existing.country === "NG" && existing.timezone === "Africa/Lagos";
  if (!isLegacyDefault || !resolveLocation) return;

  const detectedLocation = await resolveLocation();
  if (!detectedLocation || (!detectedLocation.country && !detectedLocation.timezone)) return;
  const detected = resolveWorkspaceLocation(detectedLocation);
  if (detected.country === existing.country && detected.timezone === existing.timezone) return;

  await db
    .update(schema.workspaces)
    .set({ country: detected.country, timezone: detected.timezone, updatedAt: new Date() })
    .where(eq(schema.workspaces.id, existing.workspaceId));
}

export async function getMembership(db: Database, workspaceId: string, userId: string) {
  const rows = await db
    .select()
    .from(schema.memberships)
    .where(and(eq(schema.memberships.workspaceId, workspaceId), eq(schema.memberships.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}
