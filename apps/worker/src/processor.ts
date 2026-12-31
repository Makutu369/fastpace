import { eq, sql, type SQL } from "drizzle-orm";
import type { Database } from "@fastpace/db";
import * as schema from "@fastpace/db/schema";
import {
  createGatewayClient,
  DEFAULT_TIMEZONE,
  DISCONNECTED_RECHECK_SECONDS,
  getMonthRangeUtc,
  JOB_MAX_ATTEMPTS,
  PERMANENT_SEND_ERROR_CODES,
  phoneDigits,
  RETRY_BACKOFF_SECONDS,
  STALE_JOB_LOCK_SECONDS,
  type GatewayClient,
  type GatewaySendResult,
} from "@fastpace/shared";
import type { WorkerEnv } from "./env";

export interface TickSummary {
  now: string;
  workerId: string;
  staleRecovered: number;
  staleUnknown: number;
  subscriptionsExpired: number;
  pausedDisconnected: number;
  canceledOrphans: number;
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  unknown: number;
  pausedByGateway: number;
  skipped: number;
  followUpDelaySeconds: number | null;
  error?: string;
}

interface QueryExecutor {
  execute(query: SQL): Promise<unknown>;
}

async function rows<T = Record<string, unknown>>(executor: QueryExecutor, query: SQL): Promise<T[]> {
  const result = (await executor.execute(query)) as { rows?: T[] } | T[];
  if (Array.isArray(result)) return result;
  return result?.rows ?? [];
}

interface JobRow {
  id: string;
  scheduled_message_id: string;
  workspace_id: string;
  account_id: string;
  status: string;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  last_error_code: string | null;
}

interface ScheduledContext {
  id: string;
  workspace_id: string;
  account_id: string;
  /** Null for WhatsApp Status jobs. */
  to_phone: string | null;
  body: string | null;
  media_key: string | null;
  media_kind: string | null;
  media_mime: string | null;
  media_filename: string | null;
  status_meta: {
    recipients?: string[] | null;
    backgroundColor?: string | null;
    font?: number | null;
  } | null;
  status: string;
  gateway_tenant_id: string;
  account_phone: string | null;
  account_status: string;
  archived_at: Date | null;
  workspace_timezone: string | null;
  contact_opted_out: boolean | null;
}

function friendlyFailure(code: string, fallback?: string): string {
  switch (code) {
    case "status_contacts_unavailable":
      return "No synced WhatsApp contacts are available for this Status. Sync contacts or choose specific recipients.";
    case "invalid_recipient":
      if (fallback?.startsWith("No status recipients available")) {
        return "No synced WhatsApp contacts are available for this Status. Sync contacts or choose specific recipients.";
      }
    case "invalid_phone":
      return "WhatsApp rejected this phone number. Check the number and try again.";
    case "recipient_opted_out":
      return "This contact has opted out of WhatsApp messages.";
    case "unsupported_media_kind":
      return "WhatsApp does not support this file type. Try an image, video, audio file, or PDF.";
    case "media_too_large":
      return "The attached file is too large for WhatsApp.";
    case "media_empty":
      return "The attached file was empty.";
    case "media_missing":
      return "The attachment is missing. Schedule a new message with the file attached.";
    case "account_unavailable":
      return "Your WhatsApp number was not available to send this message.";
    case "session_not_connected":
      return "Your WhatsApp number was disconnected.";
    default:
      return fallback?.trim() ? fallback.trim() : "WhatsApp could not send this message.";
  }
}

const UNKNOWN_REASON =
  "We couldn't confirm whether WhatsApp delivered this message. Check the chat on your phone before sending it again.";

async function insertOutboundMessage(
  tx: QueryExecutor,
  input: {
    workspaceId: string;
    accountId: string;
    scheduledMessageId: string;
    toPhone: string;
    fromPhone: string | null;
    waMessageId: string | null;
    kind: string;
    body: string | null;
    mediaKey: string | null;
    status: string;
    error?: string | null;
    sentAt: Date | null;
    now: Date;
  },
) {
  await tx.execute(sql`
    INSERT INTO messages (workspace_id, account_id, scheduled_message_id, direction, to_phone, from_phone, wa_message_id, kind, body, media_key, status, error, sent_at, created_at, updated_at)
    VALUES (
      ${input.workspaceId}::uuid, ${input.accountId}::uuid, ${input.scheduledMessageId}::uuid, 'outbound',
      ${input.toPhone}, ${input.fromPhone}, ${input.waMessageId}, ${input.kind}, ${input.body}, ${input.mediaKey},
      ${input.status}, ${input.error ?? null}, ${input.sentAt}, ${input.now.toISOString()}::timestamptz, ${input.now.toISOString()}::timestamptz
    )
    ON CONFLICT DO NOTHING
  `);
}

async function incrementUsage(tx: QueryExecutor, workspaceId: string, timezone: string | null, now: Date) {
  const { start, end } = getMonthRangeUtc(timezone || DEFAULT_TIMEZONE, now);
  await tx.execute(sql`
    INSERT INTO usage_counters (workspace_id, period_start, period_end, messages_sent)
    VALUES (${workspaceId}::uuid, ${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz, 1)
    ON CONFLICT (workspace_id, period_start)
    DO UPDATE SET messages_sent = usage_counters.messages_sent + 1, updated_at = now()
  `);
}

async function pauseScheduledForDisconnect(
  db: Database,
  accountId: string,
  scheduledMessageId: string,
  now: Date,
  recheckSeconds: number,
): Promise<void> {
  const recheck = new Date(now.getTime() + recheckSeconds * 1000);
  await db
    .update(schema.scheduledMessages)
    .set({
      status: "paused",
      failureCode: "account_not_connected",
      failureReason: "Your WhatsApp number is disconnected. Reconnect it to resume sending.",
      updatedAt: now,
    })
    .where(
      sql`${schema.scheduledMessages.accountId} = ${accountId}::uuid AND ${schema.scheduledMessages.status} = 'scheduled'`,
    );
  await db
    .update(schema.scheduledMessages)
    .set({
      status: "paused",
      failureCode: "account_not_connected",
      failureReason: "Waiting for your WhatsApp number to reconnect.",
      updatedAt: now,
    })
    .where(sql`${schema.scheduledMessages.id} = ${scheduledMessageId}::uuid AND ${schema.scheduledMessages.status} IN ('scheduled','processing')`);
  await db
    .update(schema.messageJobs)
    .set({ nextAttemptAt: recheck, updatedAt: now })
    .where(sql`${schema.messageJobs.scheduledMessageId} = ${scheduledMessageId}::uuid AND ${schema.messageJobs.status} IN ('pending','retry')`);
}

/**
 * Runs one scheduling tick. Safe to run concurrently from cron and queue
 * consumers: jobs are claimed with an atomic conditional UPDATE and only one
 * in-flight job per account is allowed at a time.
 */
export async function runTick(db: Database, env: WorkerEnv, options: { now?: Date; workerId?: string; enqueueFollowUp?: boolean } = {}): Promise<TickSummary> {
  const now = options.now ?? new Date();
  const workerId = options.workerId ?? env.WORKER_ID ?? `worker-${Math.random().toString(36).slice(2, 10)}`;
  const nowIso = now.toISOString();
  const summary: TickSummary = {
    now: nowIso,
    workerId,
    staleRecovered: 0,
    staleUnknown: 0,
    subscriptionsExpired: 0,
    pausedDisconnected: 0,
    canceledOrphans: 0,
    claimed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
    unknown: 0,
    pausedByGateway: 0,
    skipped: 0,
    followUpDelaySeconds: null,
  };

  let client: GatewayClient;
  try {
    client = createGatewayClient(env);
  } catch (err) {
    summary.error = err instanceof Error ? err.message : String(err);
    return summary;
  }

  // 1. Recover jobs whose worker lock expired (e.g. isolate crashed mid-send).
  //    Only a confirmed non-send is safe to retry.
  const staleCutoff = new Date(now.getTime() - STALE_JOB_LOCK_SECONDS * 1000).toISOString();
  const staleRows = await rows<{ status: string }>(db, sql`
    WITH recovered AS (
      UPDATE message_jobs SET
        status = CASE WHEN outcome = 'not_sent' AND attempts < max_attempts THEN 'retry' ELSE 'unknown' END,
        outcome = CASE WHEN outcome = 'not_sent' AND attempts < max_attempts THEN outcome ELSE 'unknown' END,
        last_error = 'Worker lock expired before the result was recorded',
        last_error_code = 'stale_lock', locked_at = NULL, locked_by = NULL,
        next_attempt_at = ${nowIso}::timestamptz, updated_at = now()
      WHERE status = 'processing' AND COALESCE(locked_at, updated_at) < ${staleCutoff}::timestamptz
      RETURNING scheduled_message_id, status
    )
    UPDATE scheduled_messages sm SET
      status = CASE WHEN r.status = 'retry' THEN 'scheduled' ELSE 'unknown' END,
      failure_code = CASE WHEN r.status = 'unknown' THEN 'stale_lock' END,
      failure_reason = CASE WHEN r.status = 'unknown' THEN ${UNKNOWN_REASON}::text END,
      updated_at = now()
    FROM recovered r WHERE sm.id = r.scheduled_message_id AND sm.status IN ('processing','scheduled')
    RETURNING r.status
  `);
  for (const row of staleRows) {
    if (row.status === "unknown") summary.staleUnknown += 1;
    else summary.staleRecovered += 1;
  }

  // 2. Expire paid plans whose period ended and will not renew.
  const expiredWorkspaces = await db.transaction(async (tx) => {
    const expired = await rows<{ workspace_id: string; plan_code: string }>(
      tx,
      sql`
        WITH target AS (
          SELECT s.id, s.workspace_id, s.plan_code
          FROM subscriptions s
          WHERE s.plan_code <> 'free'
            AND s.current_period_end IS NOT NULL
            AND s.current_period_end < ${nowIso}::timestamptz
            AND (s.cancel_at_period_end = true OR s.paystack_subscription_code IS NULL)
          FOR UPDATE OF s SKIP LOCKED
        )
        UPDATE subscriptions s
        SET plan_code = 'free', status = 'canceled', cancel_at_period_end = false, updated_at = now()
        FROM target t
        WHERE s.id = t.id
        RETURNING s.workspace_id
      `,
    );
    for (const row of expired) {
      await tx.update(schema.workspaces).set({ planCode: "free", updatedAt: now }).where(eq(schema.workspaces.id, row.workspace_id));
      await tx.insert(schema.auditLog).values({
        workspaceId: row.workspace_id,
        actorUserId: null,
        action: "billing.plan_expired",
        targetType: "plan",
        targetId: "free",
        metadata: { reason: "period_ended" },
      });
    }
    return expired;
  });
  summary.subscriptionsExpired = expiredWorkspaces.length;

  // 3. Pause due jobs whose account is not connected; cancel jobs whose message was canceled.
  // Hold the account lock through both updates so a simultaneous reconnect
  // cannot leave a message paused on an already connected account.
  const blocked = await rows<{ status: string }>(db, sql`
    WITH targets AS (
      SELECT j.id, a.archived_at IS NOT NULL OR sm.status = 'canceled' AS cancel_job
      FROM message_jobs j
      JOIN whatsapp_accounts a ON a.id = j.account_id
      JOIN scheduled_messages sm ON sm.id = j.scheduled_message_id
      WHERE j.status IN ('pending','retry') AND j.next_attempt_at <= ${nowIso}::timestamptz
        AND (a.status <> 'connected' OR a.archived_at IS NOT NULL OR sm.status = 'canceled')
        AND NOT EXISTS (SELECT 1 FROM message_jobs p WHERE p.account_id = j.account_id AND p.status = 'processing')
      ORDER BY j.next_attempt_at, j.id LIMIT 100 FOR UPDATE OF a, j SKIP LOCKED
    ), deferred AS (
      UPDATE message_jobs j SET
        status = CASE WHEN t.cancel_job THEN 'canceled' ELSE j.status END,
        next_attempt_at = CASE WHEN t.cancel_job THEN j.next_attempt_at
          ELSE ${nowIso}::timestamptz + make_interval(secs => ${DISCONNECTED_RECHECK_SECONDS}) END,
        updated_at = now()
      FROM targets t WHERE j.id = t.id
      RETURNING j.scheduled_message_id, j.status
    ), paused AS (
      UPDATE scheduled_messages sm SET status = 'paused', failure_code = 'account_not_connected',
        failure_reason = 'Waiting for your WhatsApp number to reconnect.', updated_at = now()
      FROM deferred d WHERE sm.id = d.scheduled_message_id AND sm.status = 'scheduled' AND d.status <> 'canceled'
    )
    SELECT status FROM deferred
  `);
  for (const row of blocked) {
    if (row.status === "canceled") summary.canceledOrphans += 1;
    else summary.pausedDisconnected += 1;
  }

  // 4. Claim at most one due job per connected account, honouring pacing and
  //    never overlapping sends on the same account.
  const dueAccounts = await rows<{ account_id: string; job_id: string }>(
    db,
    sql`
      SELECT a.id AS account_id,
        (SELECT j.id FROM message_jobs j
          JOIN scheduled_messages sm ON sm.id = j.scheduled_message_id
          WHERE j.account_id = a.id AND sm.status = 'scheduled' AND j.status IN ('pending','retry') AND j.next_attempt_at <= ${nowIso}::timestamptz
          ORDER BY j.next_attempt_at, j.id LIMIT 1) AS job_id
      FROM whatsapp_accounts a
      WHERE a.status = 'connected'
        AND a.archived_at IS NULL
        AND (a.last_sent_at IS NULL OR a.last_sent_at + make_interval(secs => a.pacing_seconds) <= ${nowIso}::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM message_jobs p WHERE p.account_id = a.id AND p.status = 'processing')
        AND EXISTS (SELECT 1 FROM message_jobs j JOIN scheduled_messages s ON s.id = j.scheduled_message_id WHERE j.account_id = a.id AND s.status = 'scheduled' AND j.status IN ('pending','retry') AND j.next_attempt_at <= ${nowIso}::timestamptz)
      ORDER BY a.last_sent_at ASC NULLS FIRST
      LIMIT 20
    `,
  );

  for (const due of dueAccounts) {
    if (!due.job_id) continue;
    // Lock only during the claim. Recheck eligibility after concurrent cron,
    // queue and manual actions, then release before doing any network I/O.
    const claimedAt = options.now ?? new Date();
    const claimIso = claimedAt.toISOString();
    const job = await db.transaction(async (tx) => {
      const [account] = await rows(tx, sql`
        SELECT id FROM whatsapp_accounts WHERE id = ${due.account_id}::uuid
          AND status = 'connected' AND archived_at IS NULL
          AND (last_sent_at IS NULL OR last_sent_at + make_interval(secs => pacing_seconds) <= ${claimIso}::timestamptz)
        FOR UPDATE SKIP LOCKED
      `);
      if (!account) return;
      const [claimed] = await rows<JobRow>(tx, sql`
        UPDATE message_jobs j
        SET status = 'processing', outcome = NULL, locked_at = ${claimIso}::timestamptz,
            locked_by = ${workerId}, attempts = j.attempts + 1, updated_at = now()
        WHERE j.id = ${due.job_id}::uuid AND j.account_id = ${due.account_id}::uuid
          AND j.status IN ('pending','retry') AND j.next_attempt_at <= ${claimIso}::timestamptz
          AND NOT EXISTS (SELECT 1 FROM message_jobs p WHERE p.account_id = j.account_id AND p.status = 'processing')
          AND EXISTS (SELECT 1 FROM scheduled_messages sm WHERE sm.id = j.scheduled_message_id AND sm.status = 'scheduled')
        RETURNING j.*
      `);
      if (!claimed) return;
      const [message] = await tx.update(schema.scheduledMessages)
        .set({ status: "processing", updatedAt: claimedAt })
        .where(sql`${schema.scheduledMessages.id} = ${claimed.scheduled_message_id}::uuid AND ${schema.scheduledMessages.status} = 'scheduled'`)
        .returning({ id: schema.scheduledMessages.id });
      if (!message) throw new Error("Message state changed during claim");
      await tx.update(schema.whatsappAccounts)
        .set({ lastSentAt: claimedAt, updatedAt: claimedAt })
        .where(eq(schema.whatsappAccounts.id, due.account_id));
      return claimed;
    });
    if (!job) continue;
    summary.claimed += 1;
    await processJob(db, client, job, claimedAt, summary);
  }

  // 5. Schedule a follow-up wake-up if more messages are waiting within a minute.
  if (options.enqueueFollowUp !== false && env.JOBS_QUEUE && !summary.error) {
    try {
      const delay = await computeFollowUpDelay(db, now);
      summary.followUpDelaySeconds = delay;
      if (delay !== null) {
        await env.JOBS_QUEUE.send({ type: "wake", at: nowIso }, { delaySeconds: delay });
      }
    } catch (err) {
      console.warn("Could not enqueue follow-up wake hint", err);
    }
  } else {
    summary.followUpDelaySeconds = await computeFollowUpDelay(db, now).catch(() => null);
  }

  return summary;
}

export async function computeFollowUpDelay(db: Database, now: Date): Promise<number | null> {
  const pendingAccounts = await rows<{
    account_id: string;
    pacing_seconds: number;
    last_sent_at: Date | string | null;
    next_job_at: Date | string;
    has_processing: boolean;
  }>(
    db,
    sql`
      SELECT a.id AS account_id, a.pacing_seconds, a.last_sent_at, MIN(j.next_attempt_at) AS next_job_at,
        EXISTS (SELECT 1 FROM message_jobs p WHERE p.account_id = a.id AND p.status = 'processing') AS has_processing
      FROM whatsapp_accounts a
      JOIN message_jobs j ON j.account_id = a.id
      JOIN scheduled_messages sm ON sm.id = j.scheduled_message_id AND sm.status = 'scheduled'
      WHERE a.status = 'connected' AND a.archived_at IS NULL AND j.status IN ('pending','retry')
      GROUP BY a.id
    `,
  );
  let minDelay: number | null = null;
  for (const row of pendingAccounts) {
    if (row.has_processing) continue;
    const nextJobAt = new Date(row.next_job_at).getTime();
    const lastSent = row.last_sent_at ? new Date(row.last_sent_at).getTime() : 0;
    const dueAt = Math.max(nextJobAt, lastSent + (row.pacing_seconds ?? 0) * 1000);
    const delay = Math.max(1, Math.ceil((dueAt - now.getTime()) / 1000));
    if (minDelay === null || delay < minDelay) minDelay = delay;
  }
  if (minDelay === null || minDelay > 60) return null;
  return Math.max(1, minDelay);
}

async function sendStatusJob(
  client: GatewayClient,
  idempotencyKey: string,
  ctx: ScheduledContext,
): Promise<GatewaySendResult> {
  const meta = ctx.status_meta && typeof ctx.status_meta === "object" ? ctx.status_meta : {};
  // recipients === null/undefined means "all contacts" (the gateway default).
  // An explicitly stored empty or malformed list must never fall back to everyone.
  let recipients: string[] | undefined;
  if (meta.recipients !== undefined && meta.recipients !== null) {
    const valid =
      Array.isArray(meta.recipients) &&
      meta.recipients.length > 0 &&
      meta.recipients.every((value): value is string => typeof value === "string" && value.trim().length > 0);
    if (!valid) {
      return {
        ok: false,
        status: 0,
        outcome: "not_sent",
        code: "invalid_recipient",
        error: "Status audience is empty or invalid",
      };
    }
    recipients = meta.recipients.map((value) => value.trim());
  }
  const body = (ctx.body ?? "").trim();
  const kind = ctx.media_kind === "image" || ctx.media_kind === "video" ? ctx.media_kind : "text";
  try {
    if (kind === "text") {
      if (!body) {
        return { ok: false, status: 0, outcome: "not_sent", code: "empty_message", error: "Status has no text" };
      }
      return await client.sendStatus(ctx.gateway_tenant_id, {
        idempotencyKey,
        type: "text",
        text: body,
        ...(typeof meta.backgroundColor === "string" && meta.backgroundColor ? { backgroundColor: meta.backgroundColor } : {}),
        ...(typeof meta.font === "number" ? { font: meta.font } : {}),
        ...(recipients ? { recipients } : {}),
      });
    }

    if (!ctx.media_key) {
      return { ok: false, status: 0, outcome: "not_sent", code: "media_missing", error: "Status media not found in storage" };
    }
    return await client.sendStatus(ctx.gateway_tenant_id, {
      idempotencyKey,
      type: kind,
      ...(body ? { caption: body } : {}),
      ...(recipients ? { recipients } : {}),
      mediaKey: ctx.media_key,
    });
  } catch (err) {
    console.error("Unexpected error sending status", err);
    return {
      ok: false,
      status: 0,
      outcome: "unknown",
      code: "send_exception",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function processJob(
  db: Database,
  client: GatewayClient,
  job: JobRow,
  now: Date,
  summary: TickSummary,
): Promise<void> {
  const nowIso = now.toISOString();
  const ctxRows = await rows<ScheduledContext>(
    db,
    sql`
      SELECT sm.id, sm.workspace_id, sm.account_id, sm.to_phone, sm.body, sm.media_key, sm.media_kind, sm.media_mime, sm.media_filename,
             sm.status_meta, sm.status, a.gateway_tenant_id, a.phone AS account_phone, a.status AS account_status, a.archived_at,
             w.timezone AS workspace_timezone,
             (SELECT c.opted_out FROM contacts c WHERE c.workspace_id = sm.workspace_id AND c.phone = sm.to_phone LIMIT 1) AS contact_opted_out
      FROM scheduled_messages sm
      JOIN whatsapp_accounts a ON a.id = sm.account_id
      JOIN workspaces w ON w.id = sm.workspace_id
      WHERE sm.id = ${job.scheduled_message_id}::uuid
      LIMIT 1
    `,
  );
  const ctx = ctxRows[0];

  const releaseLock = async (updates: Partial<typeof schema.messageJobs.$inferInsert>) => {
    await db
      .update(schema.messageJobs)
      .set({ lockedAt: null, lockedBy: null, updatedAt: now, ...updates })
      .where(eq(schema.messageJobs.id, job.id));
  };

  if (!ctx) {
    await releaseLock({ status: "failed", outcome: "not_sent", lastError: "Scheduled message not found", lastErrorCode: "message_missing" });
    summary.failed += 1;
    return;
  }

  if (ctx.status === "canceled") {
    await releaseLock({ status: "canceled" });
    summary.canceledOrphans += 1;
    return;
  }

  // Account went offline between claim selection and now: put the job back.
  if (ctx.account_status !== "connected" || ctx.archived_at) {
    await pauseScheduledForDisconnect(db, ctx.account_id, ctx.id, now, DISCONNECTED_RECHECK_SECONDS);
    await releaseLock({
      status: "pending",
      attempts: Math.max(0, job.attempts - 1),
      nextAttemptAt: new Date(now.getTime() + DISCONNECTED_RECHECK_SECONDS * 1000),
      lastErrorCode: "session_not_connected",
      lastError: "Account not connected",
    });
    summary.skipped += 1;
    return;
  }

  const failPermanently = async (code: string, message: string) => {
    await db.transaction(async (tx) => {
      await tx
        .update(schema.messageJobs)
        .set({
          status: "failed",
          outcome: "not_sent",
          lastError: message,
          lastErrorCode: code,
          lockedAt: null,
          lockedBy: null,
          updatedAt: now,
        })
        .where(eq(schema.messageJobs.id, job.id));
      await tx
        .update(schema.scheduledMessages)
        .set({
          status: "failed",
          failureCode: code,
          failureReason: friendlyFailure(code, message),
          updatedAt: now,
        })
        .where(eq(schema.scheduledMessages.id, ctx.id));
    });
    summary.failed += 1;
  };

  const isStatus = !ctx.to_phone;
  const isGroup = !!ctx.to_phone && ctx.to_phone.endsWith("@g.us");
  const idempotencyKey = job.id;

  // Respect opt-outs at send time as well (the contact may have opted out after scheduling).
  // Status broadcasts aren't addressed to a single contact, so this does not apply.
  if (!isStatus && ctx.contact_opted_out === true) {
    await failPermanently("recipient_opted_out", "Recipient opted out of WhatsApp messages");
    return;
  }

  // ---- Send through the gateway. Status jobs broadcast via status@broadcast (no single
  //      recipient); regular messages are addressed to the recipient phone.
  let result: GatewaySendResult;
  const to = isStatus ? "" : ctx.to_phone!.includes("@") ? ctx.to_phone! : phoneDigits(ctx.to_phone!);

  if (!ctx.media_key && ctx.media_kind && ctx.media_kind !== "text") {
    await failPermanently("media_missing", "The scheduled attachment has no storage key");
    return;
  }
  if (isStatus) {
    result = await sendStatusJob(client, idempotencyKey, ctx);
  } else if (ctx.media_key) {
    const kind = (ctx.media_kind || "document") as "image" | "video" | "audio" | "document";
    const mime = ctx.media_mime || "application/octet-stream";
    try {
      result = await client.sendMedia(ctx.gateway_tenant_id, {
        to,
        kind,
        mimeType: mime,
        fileName: ctx.media_filename || "attachment",
        caption: ctx.body ?? undefined,
        mediaKey: ctx.media_key,
        idempotencyKey,
      });
    } catch (err) {
      console.error("Unexpected error sending media", err);
      result = { ok: false, status: 0, outcome: "unknown", code: "send_exception", error: err instanceof Error ? err.message : String(err) };
    }
  } else {
    const text = (ctx.body ?? "").trim();
    if (!text) {
      await failPermanently("empty_message", "Message has no text or media");
      return;
    }
    try {
      result = await client.sendText(ctx.gateway_tenant_id, { to, text, idempotencyKey });
    } catch (err) {
      console.error("Unexpected error sending text", err);
      result = { ok: false, status: 0, outcome: "unknown", code: "send_exception", error: err instanceof Error ? err.message : String(err) };
    }
  }

  // ---- Apply the outcome.
  if (result.ok || result.outcome === "sent") {
    const waMessageId = result.waMessageId ?? null;
    // A large Status audience can take tens of seconds to prepare before the ACK.
    const sentAt = isStatus ? new Date() : now;
    await db.transaction(async (tx) => {
      await tx
        .update(schema.messageJobs)
        .set({
          status: "done",
          outcome: "sent",
          gatewayMessageId: waMessageId,
          lastError: null,
          lastErrorCode: null,
          lockedAt: null,
          lockedBy: null,
          updatedAt: sentAt,
        })
        .where(eq(schema.messageJobs.id, job.id));
      await tx
        .update(schema.scheduledMessages)
        .set({ status: "sent", sentAt, failureCode: null, failureReason: null, updatedAt: sentAt })
        .where(eq(schema.scheduledMessages.id, ctx.id));
      if (!isStatus) {
        await insertOutboundMessage(tx, {
          workspaceId: ctx.workspace_id,
          accountId: ctx.account_id,
          scheduledMessageId: ctx.id,
          toPhone: ctx.to_phone!,
          fromPhone: ctx.account_phone,
          waMessageId,
          kind: ctx.media_kind || "text",
          body: ctx.body,
          mediaKey: ctx.media_key,
          status: "sent",
          sentAt: now,
          now,
        });
      }
      // Status and group posts have their own monthly limits; only direct
      // messages consume the regular message allowance.
      if (!isStatus && !isGroup) {
        await incrementUsage(tx, ctx.workspace_id, ctx.workspace_timezone, now);
      }
      await tx.insert(schema.auditLog).values({
        workspaceId: ctx.workspace_id,
        actorUserId: null,
        action: isStatus ? "status.sent" : "message.sent",
        targetType: "scheduled_message",
        targetId: ctx.id,
        metadata: { jobId: job.id, waMessageId, accountId: ctx.account_id, attempt: job.attempts, status: isStatus },
      });
    });
    summary.sent += 1;
    return;
  }

  const code = result.code || "send_failed";
  const errorMessage = result.error || "Gateway send failed";

  // Concurrent duplicate request still in flight: safe to retry because the
  // gateway deduplicates on the idempotency key.
  if (code === "send_in_progress" && client.provider === "legacy") {
    const nextAttemptAt = new Date(now.getTime() + 15_000);
    await releaseLock({
      status: "retry",
      attempts: Math.max(0, job.attempts - 1),
      nextAttemptAt,
      lastError: errorMessage,
      lastErrorCode: code,
    });
    await db
      .update(schema.scheduledMessages)
      .set({ status: "scheduled", updatedAt: now })
      .where(sql`${schema.scheduledMessages.id} = ${ctx.id}::uuid AND ${schema.scheduledMessages.status} = 'processing'`);
    summary.retried += 1;
    return;
  }

  if (result.outcome === "not_sent") {
    // The gateway says nothing was sent: safe to retry, fail, or pause.
    if (code === "session_not_connected" || (client.provider === "legacy" && result.status === 409 && !PERMANENT_SEND_ERROR_CODES.has(code))) {
      // Account is offline: pause this and every other scheduled message for the account.
      const pausedAt = now;
      await db.transaction(async (tx) => {
        await tx
          .update(schema.whatsappAccounts)
          .set({
            status: "disconnected",
            lastError: errorMessage.slice(0, 300),
            lastSeenAt: pausedAt,
            updatedAt: pausedAt,
          })
          .where(sql`${schema.whatsappAccounts.id} = ${ctx.account_id}::uuid AND ${schema.whatsappAccounts.status} = 'connected'`);
        await tx
          .update(schema.scheduledMessages)
          .set({
            status: "paused",
            failureCode: "account_not_connected",
            failureReason: "Your WhatsApp number is disconnected. Reconnect it to resume sending.",
            updatedAt: pausedAt,
          })
          .where(
            sql`${schema.scheduledMessages.accountId} = ${ctx.account_id}::uuid AND ${schema.scheduledMessages.status} = 'scheduled'`,
          );
        await tx
          .update(schema.scheduledMessages)
          .set({
            status: "paused",
            failureCode: "account_not_connected",
            failureReason: "Your WhatsApp number is disconnected. Reconnect it to resume sending.",
            updatedAt: pausedAt,
          })
          .where(sql`${schema.scheduledMessages.id} = ${ctx.id}::uuid AND ${schema.scheduledMessages.status} = 'processing'`);
        await tx
          .update(schema.messageJobs)
          .set({
            status: "pending",
            attempts: Math.max(0, job.attempts - 1),
            nextAttemptAt: new Date(pausedAt.getTime() + DISCONNECTED_RECHECK_SECONDS * 1000),
            lastError: errorMessage,
            lastErrorCode: "session_not_connected",
            lockedAt: null,
            lockedBy: null,
            updatedAt: pausedAt,
          })
          .where(eq(schema.messageJobs.id, job.id));
        await tx.insert(schema.auditLog).values({
          workspaceId: ctx.workspace_id,
          actorUserId: null,
          action: "account.disconnected_by_gateway",
          targetType: "whatsapp_account",
          targetId: ctx.account_id,
          metadata: { code, error: errorMessage },
        });
      });
      summary.pausedByGateway += 1;
      return;
    }

    if (PERMANENT_SEND_ERROR_CODES.has(code)) {
      await failPermanently(code, errorMessage);
      return;
    }

    if (job.attempts >= job.max_attempts) {
      await db.transaction(async (tx) => {
        await tx
          .update(schema.messageJobs)
          .set({
            status: "failed",
            outcome: "not_sent",
            lastError: errorMessage,
            lastErrorCode: code,
            lockedAt: null,
            lockedBy: null,
            updatedAt: now,
          })
          .where(eq(schema.messageJobs.id, job.id));
        await tx
          .update(schema.scheduledMessages)
          .set({
            status: "failed",
            failureCode: code,
            failureReason: `${friendlyFailure(code, errorMessage)} (gave up after ${job.attempts} attempts)`,
            updatedAt: now,
          })
          .where(eq(schema.scheduledMessages.id, ctx.id));
      });
      summary.failed += 1;
      return;
    }

    const backoffIndex = Math.min(Math.max(job.attempts - 1, 0), RETRY_BACKOFF_SECONDS.length - 1);
    const nextAttemptAt = new Date(now.getTime() + RETRY_BACKOFF_SECONDS[backoffIndex] * 1000);
    await db.transaction(async (tx) => {
      await tx
        .update(schema.messageJobs)
        .set({
          status: "retry",
          outcome: "not_sent",
          nextAttemptAt,
          lastError: errorMessage,
          lastErrorCode: code,
          lockedAt: null,
          lockedBy: null,
          updatedAt: now,
        })
        .where(eq(schema.messageJobs.id, job.id));
      await tx
        .update(schema.scheduledMessages)
        .set({ status: "scheduled", updatedAt: now })
        .where(sql`${schema.scheduledMessages.id} = ${ctx.id}::uuid AND ${schema.scheduledMessages.status} = 'processing'`);
    });
    summary.retried += 1;
    return;
  }

  // Unknown outcome: the gateway may or may not have sent the message. Never
  // retry automatically — flag it for the user to check on their phone.
  await db.transaction(async (tx) => {
    await tx
      .update(schema.messageJobs)
      .set({
        status: "unknown",
        outcome: "unknown",
        lastError: errorMessage,
        lastErrorCode: code,
        lockedAt: null,
        lockedBy: null,
        updatedAt: now,
      })
      .where(eq(schema.messageJobs.id, job.id));
    await tx
      .update(schema.scheduledMessages)
      .set({
        status: "unknown", failureCode: code, updatedAt: now,
        failureReason: isStatus
          ? "WhatsApp didn't confirm this Status. Check My Status on your phone before posting it again."
          : UNKNOWN_REASON,
      })
      .where(eq(schema.scheduledMessages.id, ctx.id));
    if (!isStatus) {
      await insertOutboundMessage(tx, {
        workspaceId: ctx.workspace_id,
        accountId: ctx.account_id,
        scheduledMessageId: ctx.id,
        toPhone: ctx.to_phone!,
        fromPhone: ctx.account_phone,
        waMessageId: null,
        kind: ctx.media_kind || "text",
        body: ctx.body,
        mediaKey: ctx.media_key,
        status: "unknown",
        error: errorMessage,
        sentAt: null,
        now,
      });
    }
    await tx.insert(schema.auditLog).values({
      workspaceId: ctx.workspace_id,
      actorUserId: null,
      action: "message.outcome_unknown",
      targetType: "scheduled_message",
      targetId: ctx.id,
      metadata: { jobId: job.id, code, error: errorMessage, attempt: job.attempts },
    });
  });
  summary.unknown += 1;
}

export { JOB_MAX_ATTEMPTS };
