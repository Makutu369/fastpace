import { neonMedia, MEDIA_LIMITS } from "@fastpace/shared";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { createGatewayClient, createAccountSchema, dialCodeForCountry, normalizePhone, PhoneError, isConnectedStatus, JOB_MAX_ATTEMPTS } from "@fastpace/shared";
import type { GatewayClient } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import { createApp, parseInput, requireAuth, requireRole, requireWorkspace, wakeWorker, type AppContext } from "../context";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { logAudit } from "../services/audit";
import { applyGatewayStatus } from "../services/gateway-status";
import { getWorkspacePlan, getWorkspaceUsage } from "../services/usage";
import { pauseScheduledForAccount, resumePausedForAccount } from "../services/accounts";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

function gateway(c: AppContext): GatewayClient {
  try {
    return createGatewayClient(c.env);
  } catch (err) {
    if (err instanceof Error && "code" in err && (err as { code?: string }).code === "gateway_not_configured") {
      throw new ApiError(503, "gateway_not_configured", "WhatsApp gateway is not configured. Set GATEWAY_URL on the API worker.");
    }
    throw err;
  }
}

function mapGatewayError(err: unknown): never {
  if (err && typeof err === "object" && "name" in err && (err as { name?: string }).name === "GatewayError") {
    const e = err as unknown as { status?: number; code?: string; message: string };
    const status = e.status && e.status >= 500 ? 502 : e.status && e.status >= 400 ? e.status : 502;
    if (e.code === "gateway_not_configured") throw new ApiError(503, "gateway_not_configured", e.message);
    throw new ApiError(status === 404 ? 404 : 502, e.code || "gateway_error", e.message);
  }
  throw err;
}

async function loadAccount(c: AppContext, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("WhatsApp number not found", "account_not_found");
  const rows = await c.var.db
    .select()
    .from(schema.whatsappAccounts)
    .where(and(eq(schema.whatsappAccounts.id, id), eq(schema.whatsappAccounts.workspaceId, c.var.workspace.id)))
    .limit(1);
  if (!rows[0]) throw notFound("WhatsApp number not found", "account_not_found");
  return rows[0];
}

async function assertStatusQuota(c: AppContext) {
  const db = c.var.db;
  const plan = await getWorkspacePlan(db, c.var.workspace);
  const usage = await getWorkspaceUsage(db, c.var.workspace);
  const limit = plan.limits.maxStatusPostsPerMonth;
  if (limit == null) return;
  if (limit === 0) {
    throw new ApiError(403, "plan_limit_status", `Your ${plan.name} plan doesn't include Status posts. Upgrade to post Status updates.`);
  }
  if (usage.statusPostsThisMonth >= limit) {
    throw new ApiError(
      403,
      "plan_limit_status",
      `You've reached the ${limit} Status posts included in your ${plan.name} plan this month. Upgrade to post more.`,
    );
  }
}

function webhookUrl(c: AppContext): string | undefined {
  const base = c.env.API_PUBLIC_URL?.replace(/\/$/, "");
  return base ? `${base}/internal/gateway/events` : undefined;
}

app.get("/", async (c) => {
  const rows = await c.var.db
    .select()
    .from(schema.whatsappAccounts)
    .where(and(eq(schema.whatsappAccounts.workspaceId, c.var.workspace.id), isNull(schema.whatsappAccounts.archivedAt)))
    .orderBy(schema.whatsappAccounts.createdAt);
  return c.json({ accounts: rows });
});

app.post("/", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const body = parseInput(createAccountSchema, await c.req.json().catch(() => ({})));
  const db = c.var.db;
  const workspace = c.var.workspace;

  const plan = await getWorkspacePlan(db, workspace);
  const usage = await getWorkspaceUsage(db, workspace);
  if (usage.accounts >= plan.limits.maxAccounts) {
    throw new ApiError(
      403,
      "plan_limit_accounts",
      `Your ${plan.name} plan includes ${plan.limits.maxAccounts} WhatsApp number${plan.limits.maxAccounts === 1 ? "" : "s"}. Upgrade to connect more.`,
    );
  }

  let phone: string | null = null;
  if (body.phone) {
    try {
      phone = normalizePhone(body.phone, dialCodeForCountry(workspace.country));
    } catch (err) {
      if (err instanceof PhoneError) throw badRequest(err.message, "invalid_phone");
      throw err;
    }
  }

  const id = crypto.randomUUID();
  const tenantId = `wa_${id}`;
  const client = gateway(c);
  try {
    await client.upsertTenant(tenantId, { name: `${workspace.name} — ${body.label}`.slice(0, 80), webhookUrl: webhookUrl(c) });
  } catch (err) {
    mapGatewayError(err);
  }

  const [account] = await db
    .insert(schema.whatsappAccounts)
    .values({
      id,
      workspaceId: workspace.id,
      label: body.label,
      phone,
      gatewayTenantId: tenantId,
      status: "unpaired",
      pairedBy: c.var.user.id,
    })
    .returning();

  await logAudit(db, {
    workspaceId: workspace.id,
    actorUserId: c.var.user.id,
    action: "account.created",
    targetType: "whatsapp_account",
    targetId: account.id,
    metadata: { label: account.label, tenantId },
  });
  return c.json({ account }, 201);
});

app.get("/:id", async (c) => {
  const account = await loadAccount(c, c.req.param("id"));
  return c.json({ account });
});

// Refresh status from the gateway (also resumes paused messages when connected).
app.post("/:id/refresh", async (c) => {
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const client = gateway(c);
  let tenant;
  try {
    tenant = await client.getTenant(account.gatewayTenantId);
  } catch (err) {
    mapGatewayError(err);
  }
  const live = tenant.live;
  const rawStatus = live?.connected
    ? "connected"
    : live?.pairing
      ? "pairing"
      : live?.halted
        ? "paused"
        : tenant.status || account.status;
  const result = await applyGatewayStatus(c.var.db, account.id, rawStatus, {
    lastError: tenant.last_error ?? null,
    deviceJid: live?.jid || tenant.device_jid || null,
    source: "refresh",
  });
  return c.json({ account: result?.account ?? account, resumed: result?.resumed ?? 0, expired: result?.expired ?? 0 });
});

// Begin QR pairing and fetch the first code (waits up to ~15s at the gateway).
app.post("/:id/pair/qr", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const client = gateway(c);
  let result;
  try {
    result = await client.pairQR(account.gatewayTenantId);
  } catch (err) {
    mapGatewayError(err);
  }
  if (result.already_connected) {
    const applied = await applyGatewayStatus(c.var.db, account.id, "connected", { source: "pair" }, new Date());
    return c.json({ alreadyConnected: true, qr: null, account: applied?.account ?? account, resumed: applied?.resumed ?? 0 });
  }
  const qr = result.qr ?? null;
  const isConnected = qr?.event === "success" || qr?.event === "connected";
  const applied = await applyGatewayStatus(c.var.db, account.id, isConnected ? "connected" : "pairing", {
    source: "pair",
  });
  return c.json({ alreadyConnected: false, qr, account: applied?.account ?? account });
});

// Proxy the gateway SSE stream so the dashboard can show fresh QR codes.
app.get("/:id/pair/qr/stream", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const client = gateway(c);
  let upstream: Response;
  try {
    upstream = await client.pairQRStream(account.gatewayTenantId);
  } catch (err) {
    mapGatewayError(err);
  }
  if (!upstream.body) throw new ApiError(502, "gateway_error", "Gateway returned no QR stream");
  await c.var.db
    .update(schema.whatsappAccounts)
    .set({ status: "pairing", updatedAt: new Date() })
    .where(and(eq(schema.whatsappAccounts.id, account.id), ne(schema.whatsappAccounts.status, "paused")));
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
});

// Try to reconnect an existing linked-device session.
app.post("/:id/reconnect", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const client = gateway(c);
  let tenant;
  try {
    await client.reconnect(account.gatewayTenantId);
    tenant = await client.getTenant(account.gatewayTenantId);
  } catch (err) {
    mapGatewayError(err);
  }
  const live = tenant.live;
  const rawStatus = live?.connected ? "connected" : live?.pairing ? "pairing" : tenant.status || "disconnected";
  const result = await applyGatewayStatus(c.var.db, account.id, rawStatus, {
    lastError: tenant.last_error ?? null,
    deviceJid: live?.jid || tenant.device_jid || null,
    source: "reconnect",
  });
  return c.json({ account: result?.account ?? account, resumed: result?.resumed ?? 0, expired: result?.expired ?? 0 });
});

// Disconnect (log out) the linked device. Pending messages are paused.
app.post("/:id/disconnect", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const client = gateway(c);
  try {
    await client.logout(account.gatewayTenantId);
  } catch (err) {
    // Logging out an already-offline session should still disconnect locally.
    const e = err as { status?: number };
    if (e.status !== 404 && e.status !== 409) {
      // Continue: local state still needs to reflect the user's intent.
      console.warn("Gateway logout failed", err);
    }
  }
  const result = await applyGatewayStatus(
    c.var.db,
    account.id,
    "disconnected",
    { lastError: "Disconnected by you", source: "manual_disconnect" },
    new Date(),
  );
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "account.disconnected",
    targetType: "whatsapp_account",
    targetId: account.id,
  });
  return c.json({ account: result?.account ?? account, paused: result?.paused ?? 0 });
});

// Pause / resume sending manually without unlinking the device.
app.post("/:id/pause", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const { updated, paused } = await c.var.db.transaction(async (tx) => {
    const [updated] = await tx.update(schema.whatsappAccounts)
      .set({ status: "paused", lastError: "Sending paused by you", updatedAt: new Date() })
      .where(and(eq(schema.whatsappAccounts.id, account.id), isNull(schema.whatsappAccounts.archivedAt)))
      .returning();
    if (!updated) throw conflict("Account state changed. Refresh and try again.", "invalid_state");
    const paused = await pauseScheduledForAccount(tx, account.id, "Sending was paused for this number.");
    return { updated, paused };
  });
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "account.paused",
    targetType: "whatsapp_account",
    targetId: account.id,
  });
  return c.json({ account: updated, paused });
});

app.post("/:id/resume", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const manuallyPaused = account.status === "paused" && account.lastError === "Sending paused by you";
  if (!isConnectedStatus(account.status) && !manuallyPaused) {
    throw conflict("Reconnect your WhatsApp number first, then it will resume automatically.", "account_not_connected");
  }
  const resumed = await c.var.db.transaction(async (tx) => {
    const [updated] = await tx.update(schema.whatsappAccounts)
      .set({ status: "connected", lastError: null, updatedAt: new Date(), lastGatewayEventAt: new Date() })
      .where(and(
        eq(schema.whatsappAccounts.id, account.id), isNull(schema.whatsappAccounts.archivedAt),
        eq(schema.whatsappAccounts.status, account.status),
        manuallyPaused ? eq(schema.whatsappAccounts.lastError, "Sending paused by you") : undefined,
      )).returning({ id: schema.whatsappAccounts.id });
    if (!updated) throw conflict("Account state changed. Refresh and try again.", "invalid_state");
    return resumePausedForAccount(tx, account.id);
  });
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "account.resumed",
    targetType: "whatsapp_account",
    targetId: account.id,
  });
  return c.json({ resumed: resumed.resumed, expired: resumed.expired });
});

// Update pacing (minimum seconds between sends) on an account.
app.patch("/:id", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  const body = parseInput(
    z.object({
      label: z.string().trim().min(2).max(80).optional(),
      pacingSeconds: z.number().int().min(0).max(300).optional(),
    }),
    await c.req.json().catch(() => ({})),
  );
  const [updated] = await c.var.db
    .update(schema.whatsappAccounts)
    .set({
      ...(body.label !== undefined ? { label: body.label } : {}),
      ...(body.pacingSeconds !== undefined ? { pacingSeconds: body.pacingSeconds } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.whatsappAccounts.id, account.id))
    .returning();
  return c.json({ account: updated });
});

// Archive a number: cancels everything pending and unlinks the device.
app.delete("/:id", async (c) => {
  requireRole(c.var.role, ["owner", "admin"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) return c.json({ ok: true });
  const db = c.var.db;
  const now = new Date();

  // Do not archive while a send is mid-flight; ask the user to retry shortly.
  const processing = await db
    .select({ id: schema.messageJobs.id })
    .from(schema.messageJobs)
    .where(and(eq(schema.messageJobs.accountId, account.id), eq(schema.messageJobs.status, "processing")))
    .limit(1);
  if (processing[0]) {
    throw conflict("A message is being sent right now. Try again in a moment.", "job_in_progress");
  }

  await db.transaction(async (tx) => {
    const pending = await tx
      .select({ id: schema.scheduledMessages.id })
      .from(schema.scheduledMessages)
      .where(
        and(
          eq(schema.scheduledMessages.accountId, account.id),
          sql`${schema.scheduledMessages.status} IN ('scheduled','paused','processing')`,
        ),
      );
    if (pending.length) {
      const ids = pending.map((p) => p.id);
      await tx
        .update(schema.messageJobs)
        .set({ status: "canceled", updatedAt: now })
        .where(and(inArray(schema.messageJobs.scheduledMessageId, ids), ne(schema.messageJobs.status, "done")));
    }
    await tx
      .update(schema.scheduledMessages)
      .set({
        status: "canceled",
        canceledAt: now,
        failureReason: "WhatsApp number was removed",
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.scheduledMessages.accountId, account.id),
          sql`${schema.scheduledMessages.status} IN ('scheduled','paused','processing','retry')`,
        ),
      );
    await tx
      .update(schema.whatsappAccounts)
      .set({ status: "archived", archivedAt: now, updatedAt: now })
      .where(eq(schema.whatsappAccounts.id, account.id));
  });

  try {
    await gateway(c).logout(account.gatewayTenantId);
  } catch (err) {
    console.warn("Gateway logout during archive failed", err);
  }
  await logAudit(db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "account.archived",
    targetType: "whatsapp_account",
    targetId: account.id,
  });
  return c.json({ ok: true });
});

app.get("/:id/wa-contacts", async (c) => {
  const account = await loadAccount(c, c.req.param("id"));
  const search = c.req.query("search")?.trim() || undefined;
  const refresh = c.req.query("refresh") === "true";
  try {
    const data = await gateway(c).listContacts(account.gatewayTenantId, { search, refresh });
    return c.json(data);
  } catch (err) {
    mapGatewayError(err);
  }
});

const photoRequest = z.object({
  jids: z.array(z.string().max(64).regex(/^\d{1,30}(?:@(?:s\.whatsapp\.net|lid)|(?:-\d{1,30})?@g\.us)$/)).min(1).max(20),
});

app.post("/:id/wa-photos", async (c) => {
  const account = await loadAccount(c, c.req.param("id"));
  const { jids } = parseInput(photoRequest, await c.req.json().catch(() => null));
  c.header("Cache-Control", "private, no-store");
  if (account.archivedAt || account.status !== "connected") return c.json({ photos: {} });
  try {
    const photos = await gateway(c).profilePhotos(account.gatewayTenantId, jids);
    return c.json({ photos });
  } catch (err) {
    mapGatewayError(err);
  }
});

app.get("/:id/wa-groups", async (c) => {
  const account = await loadAccount(c, c.req.param("id"));
  const search = c.req.query("search")?.trim() || undefined;
  const refresh = c.req.query("refresh") === "true";
  try {
    const data = await gateway(c).listGroups(account.gatewayTenantId, { search, refresh });
    return c.json(data);
  } catch (err) {
    mapGatewayError(err);
  }
});

type StatusInput = {
  kind: "text" | "image" | "video";
  text?: string;
  caption?: string;
  backgroundColor?: string;
  font?: number;
  recipients?: string[];
  file?: { bytes: ArrayBuffer; mime: string; name: string; size: number };
  scheduledFor?: string;
};

/**
 * Normalizes an optional status audience. Omitted (undefined/null) means
 * "all contacts" (the gateway falls back to its cached contact list). A
 * provided-but-empty or invalid list is rejected so it can never silently
 * become a broadcast to everyone.
 */
function normalizeStatusRecipients(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  let values: unknown[];
  if (Array.isArray(raw)) {
    values = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      throw badRequest("Pick at least one contact, or switch the audience back to all contacts.", "empty_recipients");
    }
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (!Array.isArray(parsed)) throw new Error("not an array");
        values = parsed;
      } catch {
        throw badRequest("Recipient list is not valid.", "invalid_recipients");
      }
    } else {
      values = trimmed.split(/[\n,;]+/);
    }
  } else {
    throw badRequest("Recipient list is not valid.", "invalid_recipients");
  }

  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of values) {
    if (typeof item !== "string") {
      throw badRequest("Recipient list must contain phone numbers or WhatsApp IDs.", "invalid_recipient");
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    let normalized: string;
    if (trimmed.includes("@")) {
      if (!/^[^\s@]+@[^\s@]+$/.test(trimmed)) {
        throw badRequest(`Invalid recipient: ${trimmed}`, "invalid_recipient");
      }
      normalized = trimmed;
    } else {
      const digits = trimmed.replace(/\D/g, "");
      if (digits.length < 6 || digits.length > 15) {
        throw badRequest(`Invalid recipient phone number: ${trimmed}`, "invalid_recipient");
      }
      normalized = digits;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  if (out.length === 0) {
    throw badRequest("Pick at least one contact, or switch the audience back to all contacts.", "empty_recipients");
  }
  return out;
}

function statusFileExtension(filename: string, mime: string): string {
  const match = /\.([a-zA-Z0-9]{1,10})$/.exec(filename || "");
  if (match) return `.${match[1].toLowerCase()}`;
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
  };
  return map[mime.toLowerCase()] ?? ".bin";
}

async function parseStatusInput(c: AppContext): Promise<StatusInput> {
  const contentType = c.req.header("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      throw badRequest("Could not read the uploaded file.", "invalid_upload");
    }
    const fileValue = form.get("file");
    if (!(fileValue instanceof File)) throw badRequest("Attach an image or video file.", "missing_file");
    const mime = fileValue.type.toLowerCase();
    if (!mime.startsWith("image/") && !mime.startsWith("video/")) {
      throw badRequest("Attach an image or video file.", "unsupported_media_kind");
    }
    const kind: "image" | "video" = mime.startsWith("video/") ? "video" : "image";
    if (!fileValue.size) throw badRequest("The attached file is empty.", "media_empty");
    if (fileValue.size > MEDIA_LIMITS[kind]) throw new ApiError(413, "media_too_large", "Status media exceeds the upload limit.");
    const caption = String(form.get("caption") || "").trim() || undefined;
    const scheduledFor = String(form.get("scheduledFor") || "").trim() || undefined;
    const recipients = normalizeStatusRecipients(form.get("recipients"));
    const bytes = await fileValue.arrayBuffer();
    return {
      kind,
      caption,
      recipients,
      scheduledFor,
      file: { bytes, mime, name: fileValue.name || "status", size: fileValue.size },
    };
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const text = String(body.text || "").trim();
  if (!text) throw badRequest("Write your status text first.", "empty_status");
  if (text.length > 700) throw badRequest("Status text is too long (max 700 characters).", "status_too_long");
  const backgroundColor =
    typeof body.backgroundColor === "string" && body.backgroundColor.trim()
      ? body.backgroundColor.trim().slice(0, 32)
      : undefined;
  const font =
    typeof body.font === "number" && Number.isInteger(body.font) && body.font >= 0 && body.font <= 5
      ? body.font
      : undefined;
  const recipients = normalizeStatusRecipients(body.recipients);
  const scheduledFor = typeof body.scheduledFor === "string" && body.scheduledFor.trim() ? body.scheduledFor.trim() : undefined;
  return { kind: "text", text, backgroundColor, font, recipients, scheduledFor };
}

function parseStatusScheduledFor(raw: string | undefined, now: Date): Date {
  if (!raw) throw badRequest("Pick a date and time to schedule this status.", "scheduled_for_required");
  const scheduledAt = new Date(raw);
  if (Number.isNaN(scheduledAt.getTime())) throw badRequest("Invalid scheduled time", "invalid_scheduled_for");
  if (scheduledAt.getTime() < now.getTime() - 30_000) {
    throw badRequest("Choose a time in the future to schedule this status.", "scheduled_in_past");
  }
  return scheduledAt;
}

function statusMetaFor(input: StatusInput) {
  return {
    recipients: input.recipients ?? null,
    backgroundColor: input.backgroundColor ?? null,
    font: input.font ?? null,
  };
}

async function uploadStatusMedia(c: AppContext, input: StatusInput): Promise<string | null> {
  if (!input.file) return null;
  const bucket = neonMedia(c.env);
  const key = `ws/${c.var.workspace.id}/status-${crypto.randomUUID()}${statusFileExtension(input.file.name, input.file.mime)}`;
  await c.var.db.insert(schema.mediaAssets).values({
    workspaceId: c.var.workspace.id, key, filename: input.file.name,
    kind: input.kind, mimeType: input.file.mime, size: input.file.bytes.byteLength,
    uploadedBy: c.var.user.id,
  });
  await bucket.put(key, input.file.bytes, input.file.mime);
  return key;
}

/**
 * Records an immediate status in `scheduled_messages` (to_phone IS NULL) so it
 * appears in status history alongside scheduled statuses. Best-effort: history
 * recording must never turn an already-delivered status into a client error.
 */
async function recordImmediateStatus(
  c: AppContext,
  accountId: string,
  input: StatusInput,
  mediaKey: string | null,
  outcome: {
    status: "sent" | "failed" | "unknown";
    failureCode?: string | null;
    failureReason?: string | null;
    now: Date;
  },
): Promise<string | null> {
  try {
    const [row] = await c.var.db
      .insert(schema.scheduledMessages)
      .values({
        workspaceId: c.var.workspace.id,
        accountId,
        contactId: null,
        toPhone: null,
        body: input.kind === "text" ? input.text ?? null : input.caption ?? null,
        mediaAssetId: null,
        mediaKind: input.kind,
        mediaMime: input.file?.mime ?? "text/plain",
        mediaFilename: input.file?.name ?? "status.txt",
        mediaSize: input.file?.size ?? null,
        mediaKey,
        statusMeta: statusMetaFor(input),
        scheduledFor: outcome.now,
        timezone: c.var.workspace.timezone || "UTC",
        status: outcome.status,
        source: "dashboard",
        createdBy: c.var.user.id,
        sentAt: outcome.status === "sent" ? new Date() : null,
        failureCode: outcome.failureCode ?? null,
        failureReason: outcome.failureReason ?? null,
      })
      .returning({ id: schema.scheduledMessages.id });
    return row?.id ?? null;
  } catch (err) {
    console.error("Failed to record immediate status history", err);
    return null;
  }
}

app.post("/:id/status", async (c) => {
  requireRole(c.var.role, ["owner", "admin", "member"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  if (account.status === "paused") throw conflict("Resume sending before posting a Status.", "account_paused");
  const input = await parseStatusInput(c);
  await assertStatusQuota(c);
  const now = new Date();
  const mediaKey = await uploadStatusMedia(c, input);

  let result;
  try {
    result = await gateway(c).sendStatus(account.gatewayTenantId, {
      type: input.kind,
      ...(input.kind === "text"
        ? { text: input.text, backgroundColor: input.backgroundColor, font: input.font }
        : {
            caption: input.caption,
            mediaKey: mediaKey ?? undefined,
          }),
      ...(input.recipients ? { recipients: input.recipients } : {}),
    });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    const statusId = await recordImmediateStatus(c, account.id, input, mediaKey, {
      status: "failed",
      failureCode: e.code || "gateway_error",
      failureReason: e.message || "Couldn't post WhatsApp status.",
      now,
    });
    await logAudit(c.var.db, {
      workspaceId: c.var.workspace.id,
      actorUserId: c.var.user.id,
      action: "status.failed",
      targetType: "scheduled_message",
      targetId: statusId,
      metadata: { accountId: account.id, kind: input.kind, code: e.code || "gateway_error" },
    });
    mapGatewayError(err);
  }

  if (!result.ok) {
    const code = result.code || "status_failed";
    const uncertain = result.outcome === "unknown";
    const message = uncertain ? "Delivery unconfirmed. Check WhatsApp before posting again." : result.error || "Couldn't post WhatsApp status.";
    const statusId = await recordImmediateStatus(c, account.id, input, mediaKey, {
      status: uncertain ? "unknown" : "failed",
      failureCode: code,
      failureReason: message,
      now,
    });
    await logAudit(c.var.db, {
      workspaceId: c.var.workspace.id,
      actorUserId: c.var.user.id,
      action: uncertain ? "status.unknown" : "status.failed",
      targetType: "scheduled_message",
      targetId: statusId,
      metadata: { accountId: account.id, kind: input.kind, code },
    });
    throw new ApiError(
      result.status >= 400 && result.status < 500 ? result.status : 502,
      code,
      message,
    );
  }

  const statusId = await recordImmediateStatus(c, account.id, input, mediaKey, { status: "sent", now });
  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "status.sent",
    targetType: "scheduled_message",
    targetId: statusId,
    metadata: {
      accountId: account.id,
      kind: input.kind,
      waMessageId: result.waMessageId ?? null,
      recipientCount: input.recipients?.length ?? null,
    },
  });
  return c.json({
    ok: true,
    messageId: result.waMessageId ?? null,
    recipientCount: input.recipients?.length ?? null,
    statusId,
  });
});

app.post("/:id/status/schedule", async (c) => {
  requireRole(c.var.role, ["owner", "admin", "member"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const input = await parseStatusInput(c);
  await assertStatusQuota(c);
  const now = new Date();
  const scheduledAt = parseStatusScheduledFor(input.scheduledFor, now);

  const db = c.var.db;
  const workspace = c.var.workspace;
  const mediaKey = await uploadStatusMedia(c, input);

  const scheduledId = await db.transaction(async (tx) => {
    const [scheduled] = await tx
      .insert(schema.scheduledMessages)
      .values({
        workspaceId: workspace.id,
        accountId: account.id,
        contactId: null,
        toPhone: null,
        body: input.kind === "text" ? input.text ?? null : input.caption ?? null,
        mediaAssetId: null,
        mediaKind: input.kind,
        mediaMime: input.file?.mime ?? "text/plain",
        mediaFilename: input.file?.name ?? "status.txt",
        mediaSize: input.file?.size ?? null,
        mediaKey,
        statusMeta: statusMetaFor(input),
        scheduledFor: scheduledAt,
        timezone: workspace.timezone || "UTC",
        status: "scheduled",
        idempotencyKey: `status-${account.id}-${crypto.randomUUID()}`,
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
      nextAttemptAt: scheduledAt,
    });
    return scheduled.id;
  });

  await logAudit(db, {
    workspaceId: workspace.id,
    actorUserId: c.var.user.id,
    action: "status.scheduled",
    targetType: "scheduled_message",
    targetId: scheduledId,
    metadata: {
      accountId: account.id,
      kind: input.kind,
      scheduledFor: scheduledAt.toISOString(),
      recipientCount: input.recipients?.length ?? null,
    },
  });

  if (scheduledAt.getTime() <= now.getTime() + 120_000) wakeWorker(c);
  return c.json({ ok: true, scheduled: scheduledId }, 201);
});

export default app;
