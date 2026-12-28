import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { createGatewayClient, createAccountSchema, dialCodeForCountry, normalizePhone, PhoneError, isConnectedStatus } from "@fastpace/shared";
import type { GatewayClient } from "@fastpace/shared";
import * as schema from "@fastpace/db/schema";
import { z } from "zod";
import { createApp, parseInput, requireAuth, requireRole, requireWorkspace, type AppContext } from "../context";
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
    .where(eq(schema.whatsappAccounts.id, account.id));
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
  const paused = await pauseScheduledForAccount(c.var.db, account.id, "Sending was paused for this number.");
  const [updated] = await c.var.db
    .update(schema.whatsappAccounts)
    .set({ status: "paused", lastError: "Sending paused by you", updatedAt: new Date() })
    .where(eq(schema.whatsappAccounts.id, account.id))
    .returning();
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
  const resumed = await resumePausedForAccount(c.var.db, account.id);
  await c.var.db
    .update(schema.whatsappAccounts)
    .set({ status: manuallyPaused ? "connected" : account.status, lastError: null, updatedAt: new Date() })
    .where(eq(schema.whatsappAccounts.id, account.id));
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

app.post("/:id/status", async (c) => {
  requireRole(c.var.role, ["owner", "admin", "member"]);
  const account = await loadAccount(c, c.req.param("id"));
  if (account.archivedAt) throw badRequest("This number has been archived", "account_archived");
  const contentType = c.req.header("content-type") || "";

  // Check if this is a schedule request
  const body = await c.req.json().catch(() => ({})) as {
    text?: string;
    backgroundColor?: string;
    font?: number;
    scheduledFor?: string;
  };
  const isScheduled = body?.scheduledFor ? true : false;

  if (contentType.includes("multipart/form-data")) {
    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw badRequest("Attach an image or video file.", "missing_file");
    const kind = file.type.startsWith("video/") ? "video" : "image";
    const caption = String(form.get("caption") || "").trim() || undefined;
    const bytes = await file.arrayBuffer();

    if (isScheduled && body.scheduledFor) {
      // Schedule the status - do NOT send immediately, store for worker to send later
      const db = c.var.db;
      const workspace = c.var.workspace;
      const now = new Date();
      const scheduledAt = new Date(body.scheduledFor);

      if (Number.isNaN(scheduledAt.getTime())) throw badRequest("Invalid scheduled time", "invalid_scheduled_for");
      if (scheduledAt.getTime() < now.getTime() - 30_000) {
        throw badRequest("Choose a time in the future to schedule this status.", "scheduled_in_past");
      }

      // Insert as a scheduled status message (no immediate send)
      const scheduledId = await db
        .insert(schema.scheduledMessages)
        .values({
          workspaceId: workspace.id,
          accountId: account.id,
          toPhone: null,
          body: "",
          mediaAssetId: null,
          mediaKind: kind,
          mediaMime: file.type || "image/jpeg",
          mediaFilename: file.name || "status.jpg",
          mediaSize: file.size ?? null,
          mediaKey: null,
          scheduledFor: scheduledAt,
          timezone: workspace.timezone || "UTC",
          status: "scheduled",
          idempotencyKey: `status-${account.id}-${Date.now()}`,
          source: "dashboard",
          createdBy: c.var.user.id,
        })
        .returning({ id: schema.scheduledMessages.id });

      await db.insert(schema.messageJobs).values({
        scheduledMessageId: scheduledId.id,
        workspaceId: workspace.id,
        accountId: account.id,
        status: "pending",
        attempts: 0,
        maxAttempts: JOB_MAX_ATTEMPTS,
        nextAttemptAt: scheduledAt,
      });

      return c.json({ ok: true, scheduled: scheduledId.id });
    } else {
      // Post status immediately
      result = await gateway(c).sendStatus(account.gatewayTenantId, {
        type: kind,
        caption,
        media: { data: bytes, mimeType: file.type || "image/jpeg", fileName: file.name || "status.jpg" },
      });
    }
  } else {
    const text = String(body.text || "").trim();
    if (!text) throw badRequest("Write your status text first.", "empty_status");

    if (isScheduled && body.scheduledFor) {
      // Schedule the status - do NOT send immediately, store for worker to send later
      const db = c.var.db;
      const workspace = c.var.workspace;
      const now = new Date();
      const scheduledAt = new Date(body.scheduledFor);

      if (Number.isNaN(scheduledAt.getTime())) throw badRequest("Invalid scheduled time", "invalid_scheduled_for");
      if (scheduledAt.getTime() < now.getTime() - 30_000) {
        throw badRequest("Choose a time in the future to schedule this status.", "scheduled_in_past");
      }

      // Insert as a scheduled status message (no immediate send)
      const scheduledId = await db
        .insert(schema.scheduledMessages)
        .values({
          workspaceId: workspace.id,
          accountId: account.id,
          toPhone: null,
          body: text,
          mediaAssetId: null,
          mediaKind: "text",
          mediaMime: "text/plain",
          mediaFilename: "status.txt",
          mediaSize: null,
          mediaKey: null,
          scheduledFor: scheduledAt,
          timezone: workspace.timezone || "UTC",
          status: "scheduled",
          idempotencyKey: `status-${account.id}-${Date.now()}`,
          source: "dashboard",
          createdBy: c.var.user.id,
        })
        .returning({ id: schema.scheduledMessages.id });

      await db.insert(schema.messageJobs).values({
        scheduledMessageId: scheduledId.id,
        workspaceId: workspace.id,
        accountId: account.id,
        status: "pending",
        attempts: 0,
        maxAttempts: JOB_MAX_ATTEMPTS,
        nextAttemptAt: scheduledAt,
      });

      return c.json({ ok: true, scheduled: scheduledId.id });
    } else {
      // Post status immediately
      result = await gateway(c).sendStatus(account.gatewayTenantId, {
        type: "text",
        text,
        backgroundColor: typeof body.backgroundColor === "string" ? body.backgroundColor : undefined,
        font: typeof body.font === "number" ? body.font : undefined,
      });
    }
  }

  if (!result.ok) {
    throw new ApiError(result.status >= 400 && result.status < 500 ? result.status : 502, result.code || "status_failed", result.error || "Couldn't post WhatsApp status.");
  }
  return c.json({ ok: true, messageId: result.waMessageId ?? null });
});

export default app;
