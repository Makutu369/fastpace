import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { MESSAGE_STATUSES } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import { createApp, requireAuth, requireWorkspace } from "../context";
import { badRequest } from "../errors";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

app.get("/", async (c) => {
  const db = c.var.db;
  const workspace = c.var.workspace;
  const limit = Math.min(Math.max(parseInt(c.req.query("limit") || "50", 10) || 50, 1), 200);
  const offset = Math.max(parseInt(c.req.query("offset") || "0", 10) || 0, 0);
  const conditions: SQL[] = [eq(schema.messages.workspaceId, workspace.id)];

  const direction = c.req.query("direction");
  if (direction) {
    if (direction !== "inbound" && direction !== "outbound") throw badRequest("Invalid direction filter", "invalid_filter");
    conditions.push(eq(schema.messages.direction, direction));
  }
  const status = c.req.query("status");
  if (status) {
    const parts = status.split(",").map((s) => s.trim());
    const invalid = parts.find((s) => !(MESSAGE_STATUSES as readonly string[]).includes(s));
    if (invalid) throw badRequest(`Unknown status filter: ${invalid}`, "invalid_filter");
    conditions.push(or(...parts.map((s) => eq(schema.messages.status, s)))!);
  }
  const accountId = c.req.query("accountId");
  if (accountId && z.string().uuid().safeParse(accountId).success) {
    conditions.push(eq(schema.messages.accountId, accountId));
  }
  const search = (c.req.query("search") || "").trim().slice(0, 100);
  if (search) {
    const like = `%${search}%`;
    conditions.push(
      or(
        ilike(schema.messages.toPhone, like),
        ilike(schema.messages.fromPhone, like),
        ilike(schema.messages.body, like),
      )!,
    );
  }

  const rows = await db
    .select({
      id: schema.messages.id,
      accountId: schema.messages.accountId,
      scheduledMessageId: schema.messages.scheduledMessageId,
      direction: schema.messages.direction,
      toPhone: schema.messages.toPhone,
      fromPhone: schema.messages.fromPhone,
      waMessageId: schema.messages.waMessageId,
      kind: schema.messages.kind,
      body: schema.messages.body,
      mediaKey: schema.messages.mediaKey,
      status: schema.messages.status,
      error: schema.messages.error,
      sentAt: schema.messages.sentAt,
      deliveredAt: schema.messages.deliveredAt,
      readAt: schema.messages.readAt,
      receivedAt: schema.messages.receivedAt,
      createdAt: schema.messages.createdAt,
      accountLabel: schema.whatsappAccounts.label,
    })
    .from(schema.messages)
    .leftJoin(schema.whatsappAccounts, eq(schema.whatsappAccounts.id, schema.messages.accountId))
    .where(and(...conditions))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit)
    .offset(offset);

  const totalRows = await db.select({ n: count() }).from(schema.messages).where(and(...conditions));
  return c.json({ messages: rows, total: Number(totalRows[0]?.n ?? 0), limit, offset });
});

export default app;
