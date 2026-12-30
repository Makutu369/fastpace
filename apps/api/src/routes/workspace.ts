import { and, desc, eq, gt, ilike, isNull, sql } from "drizzle-orm";
import {
  updateWorkspaceSchema,
  inviteMemberSchema,
  updateMemberSchema,
  isValidTimeZone,
} from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import {
  createApp,
  parseInput,
  requireAuth,
  requireRole,
  requireWorkspace,
  ownerAdmin,
  type AppContext,
} from "../context";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import { randomToken } from "../crypto";
import { logAudit } from "../services/audit";
import { renderInviteEmail, sendEmail } from "../email";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

app.get("/", async (c) => {
  return c.json({
    workspace: {
      id: c.var.workspace.id,
      name: c.var.workspace.name,
      timezone: c.var.workspace.timezone,
      country: c.var.workspace.country,
      planCode: c.var.workspace.planCode,
      createdAt: c.var.workspace.createdAt,
    },
    role: c.var.role,
  });
});

app.patch("/", ownerAdmin, async (c) => {
  const body = parseInput(updateWorkspaceSchema, await c.req.json().catch(() => ({})));
  if (body.timezone !== undefined && !isValidTimeZone(body.timezone)) {
    throw badRequest(`Unknown timezone: ${body.timezone}`, "invalid_timezone");
  }
  const updates: Partial<typeof schema.workspaces.$inferInsert> = { updatedAt: new Date() };
  if (body.name !== undefined) updates.name = body.name;
  if (body.timezone !== undefined) updates.timezone = body.timezone;
  const [updated] = await c.var.db
    .update(schema.workspaces)
    .set(updates)
    .where(eq(schema.workspaces.id, c.var.workspace.id))
    .returning();
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "workspace.updated",
    targetType: "workspace",
    targetId: c.var.workspace.id,
    metadata: { ...(body.name !== undefined ? { name: body.name } : {}), ...(body.timezone !== undefined ? { timezone: body.timezone } : {}) },
  });
  return c.json({
    workspace: {
      id: updated.id,
      name: updated.name,
      timezone: updated.timezone,
      country: updated.country,
      planCode: updated.planCode,
      createdAt: updated.createdAt,
    },
  });
});

app.get("/members", async (c) => {
  const db = c.var.db;
  const workspaceId = c.var.workspace.id;
  const [members, pendingInvites] = await Promise.all([
    db
      .select({
        id: schema.memberships.id,
        userId: schema.memberships.userId,
        role: schema.memberships.role,
        createdAt: schema.memberships.createdAt,
        name: schema.user.name,
        email: schema.user.email,
        image: schema.user.image,
      })
      .from(schema.memberships)
      .innerJoin(schema.user, eq(schema.user.id, schema.memberships.userId))
      .where(eq(schema.memberships.workspaceId, workspaceId))
      .orderBy(schema.memberships.createdAt),
    db
      .select({
        id: schema.invites.id,
        email: schema.invites.email,
        role: schema.invites.role,
        token: schema.invites.token,
        expiresAt: schema.invites.expiresAt,
        createdAt: schema.invites.createdAt,
      })
      .from(schema.invites)
      .where(
        and(
          eq(schema.invites.workspaceId, workspaceId),
          isNull(schema.invites.acceptedAt),
          gt(schema.invites.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(schema.invites.createdAt)),
  ]);
  const baseUrl = (c.env.BETTER_AUTH_URL || c.env.APP_URL || "http://localhost:5173").replace(/\/$/, "");
  return c.json({
    members,
    invites: pendingInvites.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      inviteUrl: `${baseUrl}/invite/${inv.token}`,
    })),
    me: { userId: c.var.user.id, role: c.var.role },
  });
});

app.post("/invites", ownerAdmin, async (c) => {
  const body = parseInput(inviteMemberSchema, await c.req.json().catch(() => ({})));
  const db = c.var.db;
  const workspace = c.var.workspace;
  const email = body.email.toLowerCase();

  const existingMember = await db
    .select({ id: schema.memberships.id })
    .from(schema.memberships)
    .innerJoin(schema.user, eq(schema.user.id, schema.memberships.userId))
    .where(and(eq(schema.memberships.workspaceId, workspace.id), sql`lower(${schema.user.email}) = ${email}`))
    .limit(1);
  if (existingMember[0]) throw conflict("That person is already a member of this workspace.", "already_member");

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const token = randomToken(24);
  const existingInvite = await db
    .select()
    .from(schema.invites)
    .where(
      and(
        eq(schema.invites.workspaceId, workspace.id),
        sql`lower(${schema.invites.email}) = ${email}`,
        isNull(schema.invites.acceptedAt),
        gt(schema.invites.expiresAt, now),
      ),
    )
    .limit(1);
  let invite;
  if (existingInvite[0]) {
    const [updated] = await db
      .update(schema.invites)
      .set({ token, role: body.role, expiresAt, invitedBy: c.var.user.id })
      .where(eq(schema.invites.id, existingInvite[0].id))
      .returning();
    invite = updated;
  } else {
    const [inserted] = await db
      .insert(schema.invites)
      .values({
        workspaceId: workspace.id,
        email,
        role: body.role,
        token,
        invitedBy: c.var.user.id,
        expiresAt,
      })
      .returning();
    invite = inserted;
  }

  const baseUrl = (c.env.BETTER_AUTH_URL || c.env.APP_URL || "http://localhost:5173").replace(/\/$/, "");
  const inviteUrl = `${baseUrl}/invite/${token}`;
  const mail = renderInviteEmail({
    workspaceName: workspace.name,
    inviterName: c.var.user.name || c.var.user.email,
    role: body.role,
    url: inviteUrl,
  });
  const sent = await sendEmail(c.env, { to: email, ...mail, tags: [{ name: "type", value: "invite" }] });
  await logAudit(db, {
    workspaceId: workspace.id,
    actorUserId: c.var.user.id,
    action: "member.invited",
    targetType: "invite",
    targetId: invite.id,
    metadata: { email, role: body.role },
  });
  return c.json(
    {
      invite: { id: invite.id, email: invite.email, role: invite.role, expiresAt: invite.expiresAt },
      inviteUrl,
      emailSent: sent.sent,
    },
    201,
  );
});

app.delete("/invites/:id", ownerAdmin, async (c) => {
  const id = c.req.param("id");
  if (!z.string().uuid().safeParse(id).success) throw notFound("Invite not found", "invite_not_found");
  const deleted = await c.var.db
    .delete(schema.invites)
    .where(and(eq(schema.invites.id, id), eq(schema.invites.workspaceId, c.var.workspace.id)))
    .returning({ id: schema.invites.id, email: schema.invites.email });
  if (!deleted[0]) throw notFound("Invite not found", "invite_not_found");
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "member.invite_revoked",
    targetType: "invite",
    targetId: id,
    metadata: { email: deleted[0].email },
  });
  return c.json({ ok: true });
});

async function loadMembership(c: AppContext, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Member not found", "member_not_found");
  const rows = await c.var.db
    .select()
    .from(schema.memberships)
    .where(and(eq(schema.memberships.id, id), eq(schema.memberships.workspaceId, c.var.workspace.id)))
    .limit(1);
  if (!rows[0]) throw notFound("Member not found", "member_not_found");
  return rows[0] as typeof schema.memberships.$inferSelect;
}

app.patch("/members/:id", ownerAdmin, async (c) => {
  const membership = await loadMembership(c, c.req.param("id"));
  const body = parseInput(updateMemberSchema, await c.req.json().catch(() => ({})));
  if (!body.role) throw badRequest("Choose a role", "validation_error");
  if (membership.role === "owner") throw conflict("The workspace owner's role can't be changed.", "owner_role_locked");
  if (membership.userId === c.var.user.id) throw conflict("You can't change your own role.", "cannot_change_own_role");
  const [updated] = await c.var.db
    .update(schema.memberships)
    .set({ role: body.role })
    .where(eq(schema.memberships.id, membership.id))
    .returning();
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "member.role_changed",
    targetType: "membership",
    targetId: membership.id,
    metadata: { from: membership.role, to: body.role, userId: membership.userId },
  });
  return c.json({ member: { id: updated.id, role: updated.role, userId: updated.userId } });
});

app.delete("/members/:id", ownerAdmin, async (c) => {
  const membership = await loadMembership(c, c.req.param("id"));
  if (membership.role === "owner") throw conflict("The workspace owner can't be removed.", "owner_cannot_be_removed");
  if (c.var.role === "admin" && membership.role === "admin" && membership.userId !== c.var.user.id) {
    throw forbidden("Only the owner can remove another admin.");
  }
  await c.var.db.delete(schema.memberships).where(eq(schema.memberships.id, membership.id));
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: membership.userId === c.var.user.id ? "member.left" : "member.removed",
    targetType: "membership",
    targetId: membership.id,
    metadata: { userId: membership.userId, role: membership.role },
  });
  return c.json({ ok: true });
});

app.get("/audit", ownerAdmin, async (c) => {
  const limit = Math.min(Math.max(parseInt(c.req.query("limit") || "50", 10) || 50, 1), 200);
  const rows = await c.var.db
    .select({
      id: schema.auditLog.id,
      action: schema.auditLog.action,
      targetType: schema.auditLog.targetType,
      targetId: schema.auditLog.targetId,
      metadata: schema.auditLog.metadata,
      createdAt: schema.auditLog.createdAt,
      actorName: schema.user.name,
      actorEmail: schema.user.email,
    })
    .from(schema.auditLog)
    .leftJoin(schema.user, eq(schema.user.id, schema.auditLog.actorUserId))
    .where(eq(schema.auditLog.workspaceId, c.var.workspace.id))
    .orderBy(desc(schema.auditLog.id))
    .limit(limit);
  return c.json({ entries: rows });
});

export default app;
void ilike;
void requireRole;
