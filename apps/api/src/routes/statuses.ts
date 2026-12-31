import { neonMedia } from "@fastpace/shared";
import { and, count, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import { createApp, requireAuth, requireWorkspace, type AppContext } from "../context";
import { ApiError, badRequest, notFound } from "../errors";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

const FILTERS = {
  published: ["sent", "delivered", "read"],
  scheduled: ["scheduled", "processing", "paused"],
  attention: ["failed", "unknown", "canceled"],
} as const;

type StatusFilter = keyof typeof FILTERS;

function workspaceStatusConditions(c: AppContext): SQL[] {
  return [
    eq(schema.scheduledMessages.workspaceId, c.var.workspace.id),
    // Status broadcasts live in scheduled_messages with to_phone IS NULL.
    isNull(schema.scheduledMessages.toPhone),
  ];
}

app.get("/", async (c) => {
  const scopeConditions = workspaceStatusConditions(c);

  const accountId = c.req.query("accountId")?.trim();
  if (accountId) {
    if (!z.string().uuid().safeParse(accountId).success) throw badRequest("Invalid account id", "invalid_account");
    scopeConditions.push(eq(schema.scheduledMessages.accountId, accountId));
  }

  const conditions = [...scopeConditions];
  const filterParam = c.req.query("filter")?.trim() as StatusFilter | "" | undefined;
  if (filterParam) {
    if (!(filterParam in FILTERS)) throw badRequest("Unknown status filter", "invalid_filter");
    conditions.push(inArray(schema.scheduledMessages.status, [...FILTERS[filterParam]]));
  }

  const limit = Math.min(Math.max(parseInt(c.req.query("limit") || "24", 10) || 24, 1), 100);
  const offset = Math.max(parseInt(c.req.query("offset") || "0", 10) || 0, 0);

  const baseRows = await c.var.db
    .select({
      id: schema.scheduledMessages.id,
      accountId: schema.scheduledMessages.accountId,
      accountLabel: schema.whatsappAccounts.label,
      accountPhone: schema.whatsappAccounts.phone,
      body: schema.scheduledMessages.body,
      mediaKind: schema.scheduledMessages.mediaKind,
      mediaMime: schema.scheduledMessages.mediaMime,
      mediaFilename: schema.scheduledMessages.mediaFilename,
      mediaSize: schema.scheduledMessages.mediaSize,
      mediaKey: schema.scheduledMessages.mediaKey,
      statusMeta: schema.scheduledMessages.statusMeta,
      scheduledFor: schema.scheduledMessages.scheduledFor,
      timezone: schema.scheduledMessages.timezone,
      status: schema.scheduledMessages.status,
      jobStatus: schema.messageJobs.status,
      jobOutcome: schema.messageJobs.outcome,
      source: schema.scheduledMessages.source,
      sentAt: schema.scheduledMessages.sentAt,
      canceledAt: schema.scheduledMessages.canceledAt,
      failureReason: schema.scheduledMessages.failureReason,
      failureCode: schema.scheduledMessages.failureCode,
      createdAt: schema.scheduledMessages.createdAt,
      updatedAt: schema.scheduledMessages.updatedAt,
    })
    .from(schema.scheduledMessages)
    .innerJoin(schema.whatsappAccounts, eq(schema.whatsappAccounts.id, schema.scheduledMessages.accountId))
    .leftJoin(schema.messageJobs, eq(schema.messageJobs.scheduledMessageId, schema.scheduledMessages.id))
    .where(and(...conditions))
    .orderBy(
      desc(
        sql`coalesce(${schema.scheduledMessages.sentAt}, ${schema.scheduledMessages.scheduledFor}, ${schema.scheduledMessages.createdAt})`,
      ),
    )
    .limit(limit)
    .offset(offset);

  const items = baseRows.map(({ mediaKey, ...row }) => ({
    ...row,
    hasMedia: Boolean(mediaKey),
  }));

  const totalRows = await c.var.db
    .select({ n: count() })
    .from(schema.scheduledMessages)
    .where(and(...conditions));

  const grouped = await c.var.db
    .select({ status: schema.scheduledMessages.status, n: count() })
    .from(schema.scheduledMessages)
    .where(and(...scopeConditions))
    .groupBy(schema.scheduledMessages.status);

  const statusCounts = new Map(grouped.map((g) => [g.status, Number(g.n)]));
  const sumStatuses = (statuses: readonly string[]) => statuses.reduce((sum, s) => sum + (statusCounts.get(s) ?? 0), 0);
  const counts = {
    all: grouped.reduce((sum, g) => sum + Number(g.n), 0),
    published: sumStatuses(FILTERS.published),
    scheduled: sumStatuses(FILTERS.scheduled),
    attention: sumStatuses(FILTERS.attention),
  };

  return c.json({
    items,
    total: Number(totalRows[0]?.n ?? 0),
    limit,
    offset,
    counts,
  });
});

app.get("/:id/media", async (c) => {
  const id = c.req.param("id");
  if (!z.string().uuid().safeParse(id).success) throw notFound("Status media not found", "status_media_not_found");

  const rows = await c.var.db
    .select({
      mediaKey: schema.scheduledMessages.mediaKey,
      mediaMime: schema.scheduledMessages.mediaMime,
      mediaFilename: schema.scheduledMessages.mediaFilename,
    })
    .from(schema.scheduledMessages)
    .where(
      and(
        eq(schema.scheduledMessages.id, id),
        eq(schema.scheduledMessages.workspaceId, c.var.workspace.id),
        isNull(schema.scheduledMessages.toPhone),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row?.mediaKey) throw notFound("Status media not found", "status_media_not_found");

  const bucket = neonMedia(c.env);
  const object = await bucket.get(row.mediaKey);
  if (!object?.body) throw notFound("Status media not found in storage", "status_media_not_found");

  const headers = new Headers();
  headers.set("Content-Type", row.mediaMime || object.headers.get("Content-Type") || "application/octet-stream");
  if (object.headers.has("Content-Length")) headers.set("Content-Length", object.headers.get("Content-Length")!);
  const filename = (row.mediaFilename || "status-media").replace(/["\\]/g, "");
  headers.set("Content-Disposition", `inline; filename="${filename}"`);
  headers.set("Cache-Control", "private, max-age=3600");

  return new Response(object.body, { status: 200, headers });
});

export default app;
