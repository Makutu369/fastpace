import { and, count, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import {
  createScheduledSchema,
  JOB_MAX_ATTEMPTS,
  normalizePhone,
  PhoneError,
  dialCodeForCountry,
  isValidTimeZone,
  SCHEDULED_STATUSES,
  type ScheduledStatus,
} from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import {
  createApp,
  parseInput,
  requireAuth,
  requireWorkspace,
  wakeWorker,
  type AppContext,
  type ScheduledRow,
} from "../context";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { logAudit } from "../services/audit";
import { getWorkspacePlan, getWorkspaceUsage } from "../services/usage";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

/** Shape returned to the dashboard for scheduled messages. */
export function scheduledViewColumns() {
  return {
    id: schema.scheduledMessages.id,
    accountId: schema.scheduledMessages.accountId,
    contactId: schema.scheduledMessages.contactId,
    toPhone: schema.scheduledMessages.toPhone,
    body: schema.scheduledMessages.body,
    mediaAssetId: schema.scheduledMessages.mediaAssetId,
    mediaKind: schema.scheduledMessages.mediaKind,
    mediaMime: schema.scheduledMessages.mediaMime,
    mediaFilename: schema.scheduledMessages.mediaFilename,
    mediaSize: schema.scheduledMessages.mediaSize,
    scheduledFor: schema.scheduledMessages.scheduledFor,
    timezone: schema.scheduledMessages.timezone,
    status: schema.scheduledMessages.status,
    source: schema.scheduledMessages.source,
    idempotencyKey: schema.scheduledMessages.idempotencyKey,
    createdAt: schema.scheduledMessages.createdAt,
    updatedAt: schema.scheduledMessages.updatedAt,
    sentAt: schema.scheduledMessages.sentAt,
    canceledAt: schema.scheduledMessages.canceledAt,
    failureReason: schema.scheduledMessages.failureReason,
    failureCode: schema.scheduledMessages.failureCode,
    accountLabel: schema.whatsappAccounts.label,
    accountStatus: schema.whatsappAccounts.status,
    contactName: schema.contacts.name,
    contactOptedOut: schema.contacts.optedOut,
    jobStatus: schema.messageJobs.status,
    jobAttempts: schema.messageJobs.attempts,
    jobMaxAttempts: schema.messageJobs.maxAttempts,
    jobNextAttemptAt: schema.messageJobs.nextAttemptAt,
    jobLastError: schema.messageJobs.lastError,
    jobLastErrorCode: schema.messageJobs.lastErrorCode,
    jobOutcome: schema.messageJobs.outcome,
    jobGatewayMessageId: schema.messageJobs.gatewayMessageId,
  };
}

function baseScheduledQuery(c: AppContext) {
  return c.var.db
    .select(scheduledViewColumns())
    .from(schema.scheduledMessages)
    .innerJoin(schema.whatsappAccounts, eq(schema.whatsappAccounts.id, schema.scheduledMessages.accountId))
    .innerJoin(schema.messageJobs, eq(schema.messageJobs.scheduledMessageId, schema.scheduledMessages.id))
    .leftJoin(schema.contacts, eq(schema.contacts.id, schema.scheduledMessages.contactId));
}

export async function listScheduledView(
  c: AppContext,
  opts: { upcomingOnly?: boolean; limit?: number; offset?: number; statuses?: ScheduledStatus[] },
) {
  const conditions = [
    eq(schema.scheduledMessages.workspaceId, c.var.workspace.id),
    // Status broadcasts live in the same table (to_phone IS NULL); keep them out of the regular queue.
    isNotNull(schema.scheduledMessages.toPhone),
  ];
  if (opts.upcomingOnly) {
    conditions.push(inArray(schema.scheduledMessages.status, ["scheduled", "processing", "paused"]));
  } else if (opts.statuses?.length) {
    conditions.push(inArray(schema.scheduledMessages.status, opts.statuses));
  }
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;

  const [items, totalRows] = await Promise.all([
    baseScheduledQuery(c)
      .where(and(...conditions))
      .orderBy(opts.upcomingOnly ? schema.scheduledMessages.scheduledFor : desc(schema.scheduledMessages.createdAt))
      .limit(limit)
      .offset(offset),
    c.var.db
      .select({ n: count() })
      .from(schema.scheduledMessages)
      .where(and(...conditions)),
  ]);
  return { items, total: Number(totalRows[0]?.n ?? 0), limit, offset };
}

export async function getScheduledView(c: AppContext, id: string) {
  const rows = await baseScheduledQuery(c)
    .where(and(eq(schema.scheduledMessages.id, id), eq(schema.scheduledMessages.workspaceId, c.var.workspace.id)))
    .limit(1);
  return rows[0] ?? null;
}

async function loadScheduledWithJob(c: AppContext, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Scheduled message not found", "scheduled_not_found");
  const rows = await c.var.db
    .select({ scheduled: schema.scheduledMessages, job: schema.messageJobs })
    .from(schema.scheduledMessages)
    .innerJoin(schema.messageJobs, eq(schema.messageJobs.scheduledMessageId, schema.scheduledMessages.id))
    .where(and(eq(schema.scheduledMessages.id, id), eq(schema.scheduledMessages.workspaceId, c.var.workspace.id)))
    .limit(1);
  if (!rows[0]) throw notFound("Scheduled message not found", "scheduled_not_found");
  return rows[0];
}

app.get("/", async (c) => {
  const statusParam = (c.req.query("status") || "").trim();
  let statuses: ScheduledStatus[] | undefined;
  if (statusParam) {
    const requested = statusParam.split(",").map((s) => s.trim());
    const invalid = requested.find((s) => !(SCHEDULED_STATUSES as readonly string[]).includes(s));
    if (invalid) throw badRequest(`Unknown status filter: ${invalid}`, "invalid_status");
    statuses = requested as ScheduledStatus[];
  }
  const limit = Math.min(Math.max(parseInt(c.req.query("limit") || "50", 10) || 50, 1), 200);
  const offset = Math.max(parseInt(c.req.query("offset") || "0", 10) || 0, 0);
  const upcomingOnly = c.req.query("view") === "upcoming";
  const accountId = c.req.query("accountId");
  let result;
  if (accountId && z.string().uuid().safeParse(accountId).success) {
    // Filtered by account: reuse base query directly.
    const conditions = [
      eq(schema.scheduledMessages.workspaceId, c.var.workspace.id),
      eq(schema.scheduledMessages.accountId, accountId),
      isNotNull(schema.scheduledMessages.toPhone),
    ];
    if (upcomingOnly) conditions.push(inArray(schema.scheduledMessages.status, ["scheduled", "processing", "paused"]));
    else if (statuses?.length) conditions.push(inArray(schema.scheduledMessages.status, statuses));
    const items = await baseScheduledQuery(c)
      .where(and(...conditions))
      .orderBy(upcomingOnly ? schema.scheduledMessages.scheduledFor : desc(schema.scheduledMessages.createdAt))
      .limit(limit)
      .offset(offset);
    const totalRows = await c.var.db
      .select({ n: count() })
      .from(schema.scheduledMessages)
      .where(and(...conditions));
    result = { items, total: Number(totalRows[0]?.n ?? 0), limit, offset };
  } else {
    result = await listScheduledView(c, { upcomingOnly, statuses, limit, offset });
  }
  return c.json(result);
});

app.post("/", async (c) => {
  const parsed = parseInput(createScheduledSchema, await c.req.json().catch(() => ({})));
  const db = c.var.db;
  const workspace = c.var.workspace;
  const now = new Date();

  // Idempotent create: same key returns the existing message.
  if (parsed.idempotencyKey) {
    const existing = await db
      .select({ id: schema.scheduledMessages.id })
      .from(schema.scheduledMessages)
      .where(
        and(
          eq(schema.scheduledMessages.workspaceId, workspace.id),
          eq(schema.scheduledMessages.idempotencyKey, parsed.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing[0]) {
      return c.json({ scheduled: await getScheduledView(c, existing[0].id), deduplicated: true });
    }
  }

  if (!isValidTimeZone(parsed.timezone)) throw badRequest(`Unknown timezone: ${parsed.timezone}`, "invalid_timezone");
  const scheduledFor = new Date(parsed.scheduledFor);
  if (Number.isNaN(scheduledFor.getTime())) throw badRequest("Invalid scheduled time", "invalid_scheduled_for");
  if (scheduledFor.getTime() < now.getTime() - 30_000) {
    throw badRequest("Choose a time in the future to schedule this message.", "scheduled_in_past");
  }

  const rawTo = parsed.to.trim();
  const isGroup = rawTo.endsWith("@g.us");
  let phone: string;
  if (isGroup) {
    phone = rawTo;
  } else {
    try {
      phone = normalizePhone(rawTo, dialCodeForCountry(workspace.country));
    } catch (err) {
      if (err instanceof PhoneError) throw badRequest(err.message, "invalid_phone");
      throw err;
    }
  }

  const bodyText = parsed.text?.trim() ? parsed.text.trim() : null;
  let media: typeof schema.mediaAssets.$inferSelect | null = null;
  if (parsed.mediaAssetId) {
    const rows = await db
      .select()
      .from(schema.mediaAssets)
      .where(and(eq(schema.mediaAssets.id, parsed.mediaAssetId), eq(schema.mediaAssets.workspaceId, workspace.id)))
      .limit(1);
    if (!rows[0]) throw badRequest("The attached file was not found. Upload it again.", "media_not_found");
    media = rows[0];
  }
  if (!bodyText && !media) throw badRequest("Write a message or attach a file.", "empty_message");
  if (bodyText && bodyText.length > 4096) throw badRequest("Message is too long (max 4096 characters).", "message_too_long");

  const accountRows = await db
    .select()
    .from(schema.whatsappAccounts)
    .where(and(eq(schema.whatsappAccounts.id, parsed.accountId), eq(schema.whatsappAccounts.workspaceId, workspace.id)))
    .limit(1);
  const account = accountRows[0];
  if (!account) throw notFound("WhatsApp number not found", "account_not_found");
  if (account.archivedAt) throw conflict("That WhatsApp number has been removed. Choose another.", "account_archived");

  const plan = await getWorkspacePlan(db, workspace);
  const usage = await getWorkspaceUsage(db, workspace, now);

  if (isGroup) {
    const groupLimit = plan.limits.maxGroupPostsPerMonth;
    if (groupLimit === 0) {
      throw new ApiError(403, "plan_limit_groups", `Your ${plan.name} plan doesn't include group posts. Upgrade to post in groups.`);
    }
    if (groupLimit != null && usage.groupPostsThisMonth >= groupLimit) {
      throw new ApiError(
        403,
        "plan_limit_groups",
        `You've reached the ${groupLimit} group posts included in your ${plan.name} plan this month. Upgrade to post more.`,
      );
    }
  } else {
    const pendingLimit = plan.limits.maxPendingScheduled;
    if (pendingLimit != null && usage.pendingScheduled >= pendingLimit) {
      throw new ApiError(
        403,
        "plan_limit_queue",
        `Your ${plan.name} plan allows up to ${pendingLimit} queued messages. Wait for some to send or upgrade your plan.`,
      );
    }
    const messageLimit = plan.limits.maxMessagesPerMonth;
    if (messageLimit != null && usage.messagesSent + usage.pendingScheduled >= messageLimit) {
      throw new ApiError(
        403,
        "plan_limit_messages",
        `You've reached the ${messageLimit} messages included in your ${plan.name} plan this month. Upgrade to send more.`,
      );
    }
  }

  // Contact lookup / auto-add (group chats don't create contacts).
  let contact: typeof schema.contacts.$inferSelect | null = null;
  if (!isGroup) {
    const contactRows = await db
      .select()
      .from(schema.contacts)
      .where(and(eq(schema.contacts.workspaceId, workspace.id), eq(schema.contacts.phone, phone)))
      .limit(1);
    contact = contactRows[0] ?? null;
    if (contact?.optedOut) {
      throw conflict(
        "This contact has opted out of WhatsApp messages. Remove the opt-out first if they asked to receive messages again.",
        "recipient_opted_out",
      );
    }
    if (!contact && usage.contacts < plan.limits.maxContacts) {
      const [created] = await db
        .insert(schema.contacts)
        .values({
          workspaceId: workspace.id,
          phone,
          consentSource: "Added automatically when scheduling a message",
        })
        .onConflictDoNothing()
        .returning();
      if (created) {
        contact = created;
      } else {
        const again = await db
          .select()
          .from(schema.contacts)
          .where(and(eq(schema.contacts.workspaceId, workspace.id), eq(schema.contacts.phone, phone)))
          .limit(1);
        contact = again[0] ?? null;
        if (contact?.optedOut) {
          throw conflict("This contact has opted out of WhatsApp messages.", "recipient_opted_out");
        }
      }
    }
  }

  let scheduledId: string;
  try {
    scheduledId = await db.transaction(async (tx) => {
      if (media) {
        const [available] = await tx.select({ id: schema.mediaAssets.id }).from(schema.mediaAssets)
          .where(eq(schema.mediaAssets.id, media.id)).for("key share");
        if (!available) throw badRequest("The attachment expired. Upload it again.", "media_not_found");
      }
      const [scheduled] = await tx
        .insert(schema.scheduledMessages)
        .values({
          workspaceId: workspace.id,
          accountId: account.id,
          contactId: contact?.id ?? null,
          toPhone: phone,
          body: bodyText,
          mediaAssetId: media?.id ?? null,
          mediaKind: media?.kind ?? null,
          mediaMime: media?.mimeType ?? null,
          mediaFilename: media?.filename ?? null,
          mediaSize: media?.size ?? null,
          mediaKey: media?.key ?? null,
          scheduledFor,
          timezone: parsed.timezone,
          status: "scheduled",
          idempotencyKey: parsed.idempotencyKey ?? null,
          source: "dashboard",
          createdBy: c.var.user.id,
        })
        .returning({ id: schema.scheduledMessages.id });
      await tx.insert(schema.messageJobs).values({
        scheduledMessageId: scheduled.id,
        workspaceId: workspace.id,
        accountId: account.id,
        status: "pending",
        attempts: 0,
        maxAttempts: JOB_MAX_ATTEMPTS,
        nextAttemptAt: scheduledFor,
      });
      return scheduled.id;
    });
  } catch (err: any) {
    // Unique violation on idempotency key (race): return the existing message.
    const pgCode = err?.code ?? err?.cause?.code;
    if (pgCode === "23505" && parsed.idempotencyKey) {
      const existing = await db
        .select({ id: schema.scheduledMessages.id })
        .from(schema.scheduledMessages)
        .where(
          and(
            eq(schema.scheduledMessages.workspaceId, workspace.id),
            eq(schema.scheduledMessages.idempotencyKey, parsed.idempotencyKey),
          ),
        )
        .limit(1);
      if (existing[0]) return c.json({ scheduled: await getScheduledView(c, existing[0].id), deduplicated: true });
    }
    throw err;
  }

  await logAudit(db, {
    workspaceId: workspace.id,
    actorUserId: c.var.user.id,
    action: "message.scheduled",
    targetType: "scheduled_message",
    targetId: scheduledId,
    metadata: { to: phone, scheduledFor: scheduledFor.toISOString(), accountId: account.id, hasMedia: !!media },
  });

  if (scheduledFor.getTime() <= now.getTime() + 120_000) wakeWorker(c);
  return c.json({ scheduled: await getScheduledView(c, scheduledId) }, 201);
});

app.get("/:id", async (c) => {
  const view = await getScheduledView(c, c.req.param("id"));
  if (!view) throw notFound("Scheduled message not found", "scheduled_not_found");
  return c.json({ scheduled: view });
});

const editScheduledSchema = z.object({
  text: z.string().trim().max(4096),
  scheduledFor: z.iso.datetime(),
});

async function changePendingSchedule(c: AppContext, id: string, edit?: z.infer<typeof editScheduledSchema>) {
  const { scheduled, job } = await loadScheduledWithJob(c, id);
  const now = new Date();
  const nextTime = edit ? new Date(edit.scheduledFor) : null;
  if (nextTime && nextTime <= now) throw badRequest("Choose a future send time.", "scheduled_in_past");
  if (edit && !edit.text && !scheduled.mediaKey) throw badRequest("Enter a message or caption.", "empty_message");
  if (edit && !scheduled.toPhone && edit.text.length > 700) {
    throw badRequest("Status text can contain up to 700 characters.", "message_too_long");
  }
  await c.var.db.transaction(async (tx) => {
    const [activeJob] = await tx.select().from(schema.messageJobs)
      .where(eq(schema.messageJobs.id, job.id)).for("update");
    if (!activeJob || !["pending", "retry", "paused"].includes(activeJob.status) ||
      (activeJob.attempts > 0 && activeJob.outcome !== "not_sent")) {
      throw conflict("This item can no longer be changed. Refresh the queue.", "invalid_state");
    }
    const predicate = and(eq(schema.scheduledMessages.id, scheduled.id),
      eq(schema.scheduledMessages.workspaceId, c.var.workspace.id),
      inArray(schema.scheduledMessages.status, ["scheduled", "paused"]));
    const changed = edit && nextTime
      ? await tx.update(schema.scheduledMessages)
        .set({ body: edit.text || null, scheduledFor: nextTime, updatedAt: now })
        .where(predicate).returning({ id: schema.scheduledMessages.id })
      : await tx.delete(schema.scheduledMessages).where(predicate).returning({ id: schema.scheduledMessages.id });
    if (!changed.length) throw conflict("Delivery state changed. Refresh the queue.", "invalid_state");
    if (edit && nextTime) {
      await tx.update(schema.messageJobs).set({
        nextAttemptAt: nextTime > activeJob.nextAttemptAt || activeJob.status !== "retry"
          ? nextTime : activeJob.nextAttemptAt,
        updatedAt: now,
      }).where(eq(schema.messageJobs.id, job.id));
    }
    await logAudit(tx, {
      workspaceId: c.var.workspace.id,
      actorUserId: c.var.user.id,
      action: edit ? "message.edited" : "message.deleted",
      targetType: "scheduled_message",
      targetId: scheduled.id,
    });
  });
  if (nextTime && nextTime.getTime() <= now.getTime() + 120_000) wakeWorker(c);
  return c.json({ ok: true });
}

app.patch("/:id", async (c) => {
  const edit = parseInput(editScheduledSchema, await c.req.json().catch(() => ({})));
  return changePendingSchedule(c, c.req.param("id"), edit);
});
app.delete("/:id", async (c) => changePendingSchedule(c, c.req.param("id")));

app.post("/:id/send-now", async (c) => {
  const { scheduled, job } = await loadScheduledWithJob(c, c.req.param("id"));
  const db = c.var.db;
  const now = new Date();
  if (!["scheduled", "paused"].includes(scheduled.status)) {
    throw conflict(`This message is ${scheduled.status} and cannot be sent now.`, "invalid_state");
  }
  const accountRows = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.id, scheduled.accountId)).limit(1);
  const account = accountRows[0];
  if (!account || account.status !== "connected" || account.archivedAt) {
    throw conflict("Reconnect your WhatsApp number before sending.", "account_not_connected");
  }
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(schema.messageJobs)
      .set({ nextAttemptAt: now, status: "pending", updatedAt: now })
      .where(and(eq(schema.messageJobs.id, job.id), inArray(schema.messageJobs.status, ["pending", "retry"])))
      .returning({ id: schema.messageJobs.id });
    if (!updated) throw conflict("Delivery state changed. Refresh the queue.", "invalid_state");

    await tx
      .update(schema.scheduledMessages)
      .set({ scheduledFor: now, status: "scheduled", failureReason: null, failureCode: null, updatedAt: now })
      .where(eq(schema.scheduledMessages.id, scheduled.id));
  });
  await logAudit(db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "message.send_now",
    targetType: "scheduled_message",
    targetId: scheduled.id,
  });
  wakeWorker(c);
  return c.json({ scheduled: await getScheduledView(c, scheduled.id) });
});

app.post("/:id/cancel", async (c) => {
  const { scheduled, job } = await loadScheduledWithJob(c, c.req.param("id"));
  const db = c.var.db;
  const now = new Date();
  if (["sent", "failed", "canceled", "unknown"].includes(scheduled.status)) {
    throw conflict(`This message is already ${scheduled.status}.`, "invalid_state");
  }
  if (job.status === "processing") {
    throw conflict("This message is being sent right now and can no longer be canceled.", "job_in_progress");
  }
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(schema.messageJobs)
      .set({ status: "canceled", updatedAt: now })
      .where(and(eq(schema.messageJobs.id, job.id), inArray(schema.messageJobs.status, ["pending", "retry"])))
      .returning({ id: schema.messageJobs.id });
    if (!updated) throw conflict("Delivery state changed. Refresh the queue.", "invalid_state");

    await tx
      .update(schema.scheduledMessages)
      .set({ status: "canceled", canceledAt: now, failureReason: "Canceled by you", failureCode: "canceled", updatedAt: now })
      .where(eq(schema.scheduledMessages.id, scheduled.id));
  });
  await logAudit(db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "message.canceled",
    targetType: "scheduled_message",
    targetId: scheduled.id,
  });
  return c.json({ scheduled: await getScheduledView(c, scheduled.id) });
});

app.post("/:id/retry", async (c) => {
  const { scheduled, job } = await loadScheduledWithJob(c, c.req.param("id"));
  const db = c.var.db;
  const now = new Date();
  if (scheduled.status !== "failed") {
    throw conflict(
      scheduled.status === "unknown"
        ? "This message has an unknown outcome. Check the chat on your phone; if it was not delivered, schedule it again."
        : "Only failed messages can be retried.",
      "invalid_state",
    );
  }
  if (job.outcome !== "not_sent") {
    throw conflict("This message may already have been sent, so it cannot be retried automatically.", "invalid_state");
  }
  const accountRows = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.id, scheduled.accountId)).limit(1);
  const account = accountRows[0];
  if (!account || account.status !== "connected" || account.archivedAt) {
    throw conflict("Reconnect your WhatsApp number before retrying.", "account_not_connected");
  }
  const isStatus = !scheduled.toPhone;
  const isGroup = !!scheduled.toPhone && scheduled.toPhone.endsWith("@g.us");
  if (scheduled.toPhone && !isGroup) {
    const contactRows = await db
      .select({ optedOut: schema.contacts.optedOut })
      .from(schema.contacts)
      .where(and(eq(schema.contacts.workspaceId, c.var.workspace.id), eq(schema.contacts.phone, scheduled.toPhone)))
      .limit(1);
    if (contactRows[0]?.optedOut) {
      throw conflict("This contact has opted out of WhatsApp messages.", "recipient_opted_out");
    }
  }
  const plan = await getWorkspacePlan(db, c.var.workspace);
  const usage = await getWorkspaceUsage(db, c.var.workspace, now);
  if (isStatus) {
    const limit = plan.limits.maxStatusPostsPerMonth;
    if (limit != null && usage.statusPostsThisMonth >= limit) {
      throw new ApiError(403, "plan_limit_status", limit === 0
        ? `Your ${plan.name} plan doesn't include Status posts. Upgrade to post Status updates.`
        : `You've reached the ${limit} Status posts included in your ${plan.name} plan this month. Upgrade to post more.`);
    }
  } else if (isGroup) {
    const limit = plan.limits.maxGroupPostsPerMonth;
    if (limit != null && usage.groupPostsThisMonth >= limit) {
      throw new ApiError(403, "plan_limit_groups", limit === 0
        ? `Your ${plan.name} plan doesn't include group posts. Upgrade to post in groups.`
        : `You've reached the ${limit} group posts included in your ${plan.name} plan this month. Upgrade to post more.`);
    }
  } else {
    const limit = plan.limits.maxMessagesPerMonth;
    if (limit != null && usage.messagesSent >= limit) {
      throw new ApiError(403, "plan_limit_messages", `You've reached the ${limit} messages included in your ${plan.name} plan this month. Upgrade to send more.`);
    }
  }

  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(schema.messageJobs)
      .set({
        status: "pending",
        attempts: 0,
        nextAttemptAt: now,
        lockedAt: null,
        lockedBy: null,
        lastError: null,
        lastErrorCode: null,
        outcome: null,
        gatewayMessageId: null,
        updatedAt: now,
      })
      .where(and(eq(schema.messageJobs.id, job.id), eq(schema.messageJobs.status, "failed"), eq(schema.messageJobs.outcome, "not_sent")))
      .returning({ id: schema.messageJobs.id });
    if (!updated) throw conflict("Delivery state changed. Refresh the queue.", "invalid_state");

    await tx
      .update(schema.scheduledMessages)
      .set({ status: "scheduled", scheduledFor: now, failureReason: null, failureCode: null, canceledAt: null, updatedAt: now })
      .where(eq(schema.scheduledMessages.id, scheduled.id));
  });
  await logAudit(db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "message.retried",
    targetType: "scheduled_message",
    targetId: scheduled.id,
  });
  wakeWorker(c);
  return c.json({ scheduled: await getScheduledView(c, scheduled.id) });
});

export default app;
void gte;
void sql;
void (null as unknown as ScheduledRow);
