import type { Context, MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import type { Database } from "@fastpace/db";
import type { WorkspaceRole } from "@fastpace/shared";
import type { Env } from "./env";
import { openDb } from "./db";
import { getSessionUser } from "./auth";
import { resolveRequestLocation } from "./location";
import { ensureUserWorkspace, type MembershipWithWorkspace } from "./services/workspaces";
import { ApiError, badRequest, forbidden, unauthorized } from "./errors";

export type WorkspaceRow = typeof schema.workspaces.$inferSelect;
export type AccountRow = typeof schema.whatsappAccounts.$inferSelect;
export type ContactRow = typeof schema.contacts.$inferSelect;
export type ScheduledRow = typeof schema.scheduledMessages.$inferSelect;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string | null;
}

export interface AppVariables {
  db: Database;
  user: AuthUser;
  workspace: WorkspaceRow;
  role: WorkspaceRole;
  memberships: MembershipWithWorkspace[];
}

export type AppEnv = { Bindings: Env; Variables: AppVariables };
export type AppContext = Context<AppEnv>;

export function createApp() {
  return new Hono<AppEnv>();
}

export const withDb: MiddlewareHandler<AppEnv> = async (c, next) => {
  // Already opened for this request (root app mounts withDb, and some
  // webhook sub-apps mount it again).
  if (c.get("db")) {
    await next();
    return;
  }
  const { db, close } = openDb(c.env);
  c.set("db", db);
  try {
    await next();
  } finally {
    const closing = close().catch((err) => console.error("Failed to close DB pool", err));
    try {
      c.executionCtx.waitUntil(closing);
    } catch {
      // No ExecutionContext (local Node server / tests): close inline.
      await closing;
    }
  }
};

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const db = c.get("db");
  const session = await getSessionUser(c.env, db, c.req.raw.headers);
  if (!session) throw unauthorized();
  const user = session.user as unknown as AuthUser;
  const memberships = await ensureUserWorkspace(db, user, () =>
    resolveRequestLocation(c.req.raw, null, {
      allowEgressLookup: c.env.ENVIRONMENT !== "production",
    }),
  );
  c.set("user", user);
  c.set("memberships", memberships);
  await next();
};

/** Resolves the active workspace from `X-Workspace-Id` or the user's first membership. */
export const requireWorkspace: MiddlewareHandler<AppEnv> = async (c, next) => {
  const db = c.get("db");
  const user = c.get("user");
  const requested = c.req.header("x-workspace-id")?.trim();
  const rows =
    c.get("memberships") ??
    (await db
      .select({ workspace: schema.workspaces, role: schema.memberships.role })
      .from(schema.memberships)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.memberships.workspaceId))
      .where(eq(schema.memberships.userId, user.id))
      .orderBy(schema.memberships.createdAt));
  if (rows.length === 0) throw new ApiError(500, "no_workspace", "Your account has no workspace yet. Please sign out and sign in again.");
  const chosen = requested ? rows.find((r) => r.workspace.id === requested) : rows[0];
  if (!chosen) throw forbidden("You do not have access to that workspace");
  c.set("workspace", chosen.workspace);
  c.set("role", chosen.role as WorkspaceRole);
  await next();
};

export function requireRole(role: string, allowed: WorkspaceRole[]): void {
  if (!allowed.includes(role as WorkspaceRole)) {
    throw forbidden("You need admin access to do that");
  }
}

export const ownerAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  requireRole(c.get("role"), ["owner", "admin"]);
  await next();
};

export const ownerOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  requireRole(c.get("role"), ["owner"]);
  await next();
};

export function parseInput<T>(
  schema: {
    safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  data: unknown,
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw badRequest(first?.message ?? "Invalid input", "validation_error", {
      issues: result.error.issues.map((i) => ({ path: i.path.map(String).join("."), message: i.message })),
    });
  }
  return result.data;
}

/** Sends a wake-up hint to the worker queue when available (best effort). */
export function wakeWorker(c: AppContext): void {
  const q = c.env.JOBS_QUEUE;
  if (!q) return;
  const promise = q.send({ type: "wake", at: new Date().toISOString() }).catch((err) => {
    console.warn("queue wake hint failed", err);
  });
  try {
    c.executionCtx.waitUntil(promise);
  } catch {
    void promise;
  }
}

export function bearerOrSession(c: AppContext): string | null {
  const auth = c.req.header("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  return null;
}
