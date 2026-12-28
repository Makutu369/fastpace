import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  createContactSchema,
  updateContactSchema,
  normalizePhone,
  PhoneError,
  dialCodeForCountry,
} from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import { createApp, parseInput, requireAuth, requireWorkspace, type AppContext } from "../context";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { logAudit } from "../services/audit";
import { getWorkspacePlan, getWorkspaceUsage } from "../services/usage";
import { cancelPendingForPhone, markContactOptedOut } from "../services/contacts";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

async function loadContact(c: AppContext, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Contact not found", "contact_not_found");
  const rows = await c.var.db
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.id, id), eq(schema.contacts.workspaceId, c.var.workspace.id)))
    .limit(1);
  if (!rows[0]) throw notFound("Contact not found", "contact_not_found");
  return rows[0];
}

app.get("/", async (c) => {
  const db = c.var.db;
  const workspace = c.var.workspace;
  const search = (c.req.query("search") || "").trim().slice(0, 100);
  const filter = c.req.query("filter") || "all";
  const limit = Math.min(Math.max(parseInt(c.req.query("limit") || "100", 10) || 100, 1), 200);
  const offset = Math.max(parseInt(c.req.query("offset") || "0", 10) || 0, 0);

  const conditions = [eq(schema.contacts.workspaceId, workspace.id)];
  if (search) {
    const like = `%${search}%`;
    conditions.push(
      or(
        ilike(schema.contacts.phone, like),
        ilike(schema.contacts.name, like),
        ilike(schema.contacts.email, like),
      )!,
    );
  }
  if (filter === "opted_out") conditions.push(eq(schema.contacts.optedOut, true));
  if (filter === "subscribed") conditions.push(eq(schema.contacts.optedOut, false));

  const rows = await db
    .select()
    .from(schema.contacts)
    .where(and(...conditions))
    .orderBy(desc(schema.contacts.createdAt))
    .limit(limit)
    .offset(offset);
  const totalRows = await db.select({ n: count() }).from(schema.contacts).where(and(...conditions));
  return c.json({ contacts: rows, total: Number(totalRows[0]?.n ?? 0), limit, offset });
});

app.post("/", async (c) => {
  const body = parseInput(createContactSchema, await c.req.json().catch(() => ({})));
  const db = c.var.db;
  const workspace = c.var.workspace;
  let phone: string;
  try {
    phone = normalizePhone(body.phone, dialCodeForCountry(workspace.country));
  } catch (err) {
    if (err instanceof PhoneError) throw badRequest(err.message, "invalid_phone");
    throw err;
  }

  const existing = await db
    .select({ id: schema.contacts.id })
    .from(schema.contacts)
    .where(and(eq(schema.contacts.workspaceId, workspace.id), eq(schema.contacts.phone, phone)))
    .limit(1);
  if (existing[0]) throw conflict("A contact with this phone number already exists", "contact_exists");

  const plan = await getWorkspacePlan(db, workspace);
  const usage = await getWorkspaceUsage(db, workspace);
  if (usage.contacts >= plan.limits.maxContacts) {
    throw new ApiError(
      403,
      "plan_limit_contacts",
      `Your ${plan.name} plan stores up to ${plan.limits.maxContacts} contacts. Upgrade to add more.`,
    );
  }

  const [contact] = await db
    .insert(schema.contacts)
    .values({
      workspaceId: workspace.id,
      phone,
      name: body.name ?? null,
      email: body.email ?? null,
      consentSource: body.consentSource ?? null,
      notes: body.notes ?? null,
      optedOut: body.optedOut ?? false,
      optedOutAt: body.optedOut ? new Date() : null,
      optOutReason: body.optedOut ? "Added as opted out" : null,
    })
    .returning();
  await logAudit(db, {
    workspaceId: workspace.id,
    actorUserId: c.var.user.id,
    action: "contact.created",
    targetType: "contact",
    targetId: contact.id,
    metadata: { phone },
  });
  return c.json({ contact }, 201);
});

app.patch("/:id", async (c) => {
  const contact = await loadContact(c, c.req.param("id"));
  const body = parseInput(updateContactSchema, await c.req.json().catch(() => ({})));
  const db = c.var.db;
  const workspace = c.var.workspace;
  const now = new Date();
  const updates: Partial<typeof schema.contacts.$inferInsert> = { updatedAt: now };
  if (body.name !== undefined) updates.name = body.name ?? null;
  if (body.email !== undefined) updates.email = body.email ?? null;
  if (body.consentSource !== undefined) updates.consentSource = body.consentSource ?? null;
  if (body.notes !== undefined) updates.notes = body.notes ?? null;

  const nextOptedOut = body.optedOut ?? contact.optedOut;
  const becomesOptedOut = nextOptedOut && !contact.optedOut;
  const becomesSubscribed = !nextOptedOut && contact.optedOut;

  if (becomesOptedOut) {
    updates.optedOut = true;
    updates.optedOutAt = now;
    updates.optOutReason = "Marked opted out manually";
  } else if (body.optedOut === false && contact.optedOut) {
    updates.optedOut = false;
    updates.optedOutAt = null;
    updates.optOutReason = null;
  }

  const [updated] = await db
    .update(schema.contacts)
    .set(updates)
    .where(eq(schema.contacts.id, contact.id))
    .returning();

  let canceled = 0;
  if (becomesOptedOut) {
    canceled = await cancelPendingForPhone(
      db,
      workspace.id,
      contact.phone,
      "Recipient opted out of WhatsApp messages",
      "recipient_opted_out",
    );
    await logAudit(db, {
      workspaceId: workspace.id,
      actorUserId: c.var.user.id,
      action: "contact.opted_out",
      targetType: "contact",
      targetId: contact.id,
      metadata: { canceledScheduled: canceled },
    });
  } else if (becomesSubscribed) {
    await logAudit(db, {
      workspaceId: workspace.id,
      actorUserId: c.var.user.id,
      action: "contact.resubscribed",
      targetType: "contact",
      targetId: contact.id,
    });
  }
  return c.json({ contact: updated, canceled });
});

app.delete("/:id", async (c) => {
  const contact = await loadContact(c, c.req.param("id"));
  await c.var.db.delete(schema.contacts).where(eq(schema.contacts.id, contact.id));
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "contact.deleted",
    targetType: "contact",
    targetId: contact.id,
  });
  return c.json({ ok: true });
});

export default app;
