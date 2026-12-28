import { and, eq } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import { createApp, requireAuth, type AppContext } from "../context";
import { conflict, forbidden, notFound } from "../errors";
import { logAudit } from "../services/audit";

const app = createApp();
app.use("*", requireAuth);

async function findInvite(c: AppContext) {
  const token = c.req.param("token");
  if (!token || token.length < 16) throw notFound("This invite link is not valid.", "invite_not_found");
  const rows = await c.var.db
    .select({
      invite: schema.invites,
      workspaceName: schema.workspaces.name,
      inviterName: schema.user.name,
    })
    .from(schema.invites)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.invites.workspaceId))
    .leftJoin(schema.user, eq(schema.user.id, schema.invites.invitedBy))
    .where(eq(schema.invites.token, token))
    .limit(1);
  if (!rows[0]) throw notFound("This invite link is not valid.", "invite_not_found");
  return rows[0];
}

app.get("/:token", async (c) => {
  const { invite, workspaceName, inviterName } = await findInvite(c);
  const expired = invite.expiresAt.getTime() < Date.now();
  return c.json({
    invite: {
      workspaceName,
      inviterName: inviterName ?? "A teammate",
      email: invite.email,
      role: invite.role,
      expired,
      accepted: !!invite.acceptedAt,
      expiresAt: invite.expiresAt,
      emailMatches: invite.email.toLowerCase() === c.var.user.email.toLowerCase(),
    },
    currentUser: { id: c.var.user.id, email: c.var.user.email, name: c.var.user.name },
  });
});

app.post("/:token/accept", async (c) => {
  const { invite } = await findInvite(c);
  if (invite.acceptedAt) throw conflict("This invitation has already been used.", "invite_used");
  if (invite.expiresAt.getTime() < Date.now()) throw conflict("This invitation has expired. Ask for a new one.", "invite_expired");
  if (invite.email.toLowerCase() !== c.var.user.email.toLowerCase()) {
    throw forbidden(`This invitation was sent to ${invite.email}. Sign in with that email to accept it.`);
  }
  const db = c.var.db;
  const existing = await db
    .select({ id: schema.memberships.id })
    .from(schema.memberships)
    .where(and(eq(schema.memberships.workspaceId, invite.workspaceId), eq(schema.memberships.userId, c.var.user.id)))
    .limit(1);
  if (!existing[0]) {
    await db.insert(schema.memberships).values({
      workspaceId: invite.workspaceId,
      userId: c.var.user.id,
      role: invite.role === "admin" ? "admin" : "member",
    });
  }
  await db.update(schema.invites).set({ acceptedAt: new Date() }).where(eq(schema.invites.id, invite.id));
  await logAudit(db, {
    workspaceId: invite.workspaceId,
    actorUserId: c.var.user.id,
    action: "member.joined",
    targetType: "membership",
    targetId: c.var.user.id,
    metadata: { role: invite.role, inviteId: invite.id },
  });
  return c.json({ workspaceId: invite.workspaceId, alreadyMember: !!existing[0] });
});

export default app;
