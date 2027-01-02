#!/usr/bin/env node
/**
 * Mock WhatsApp gateway for local development and demos.
 *
 * Implements the subset of the semloop-api gateway contract that Fastpace uses:
 * tenant upsert/lookup, QR pairing (including SSE stream with simulated scan),
 * reconnect/logout, text + media sends with Idempotency-Key replay, and signed
 * webhooks (session.status, message.receipt, message.received).
 *
 * This is NOT a real WhatsApp connection — use the real gateway in production.
 *
 *   node scripts/mock-gateway.mjs            # listens on :8090
 *   MOCK_GATEWAY_PORT=8090 node scripts/mock-gateway.mjs
 */
import http from "node:http";
import crypto from "node:crypto";

const PORT = parseInt(process.env.MOCK_GATEWAY_PORT ?? "8090", 10) || 8090;
const API_KEY = process.env.GATEWAY_API_KEY ?? "dev-api-key";
const WEBHOOK_SECRET = process.env.GATEWAY_WEBHOOK_SECRET ?? "dev-webhook-secret";
const PAIR_DELAY_SECONDS = Math.max(2, parseInt(process.env.MOCK_PAIR_DELAY_SECONDS ?? "12", 10) || 12);
const SEND_DELAY_MS = Math.max(0, parseInt(process.env.MOCK_SEND_DELAY_MS ?? "150", 10) || 150);
const RECEIPTS = (process.env.MOCK_RECEIPTS ?? "1") !== "0";
const PHONE = process.env.MOCK_PHONE ?? "2348012345678";
const DEVICE_JID = `${PHONE}:1@s.whatsapp.net`;
const QR_ROTATE_MS = 8000;

/** @type {Map<string, any>} */
const tenants = new Map();
/** @type {Map<string, any>} */
const idempotency = new Map();
/** @type {Map<string, Set<Function>>} */
const streams = new Map();

function nowIso() {
  return new Date().toISOString();
}

function eventId() {
  return `evt_${crypto.randomBytes(12).toString("hex")}`;
}

function hmac(secret, body) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

function log(...args) {
  console.log(`[mock-gateway ${new Date().toISOString()}]`, ...args);
}

async function deliverWebhook(tenant, event, fields) {
  const url = tenant.webhook_url || process.env.DEFAULT_WEBHOOK_URL;
  if (!url) return;
  const payload = JSON.stringify({ event, tenant_id: tenant.id, event_id: eventId(), timestamp: nowIso(), ...fields });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-WA-Tenant-ID": tenant.id,
          "X-WA-Event": event,
          ...(WEBHOOK_SECRET ? { "X-WA-Signature": `sha256=${hmac(WEBHOOK_SECRET, payload)}` } : {}),
        },
        body: payload,
        signal: AbortSignal.timeout(8000),
      });
      log(`webhook ${event} -> ${tenant.id} ${res.status}`);
      if (res.ok) return;
    } catch (err) {
      log(`webhook ${event} -> ${tenant.id} failed (attempt ${attempt}): ${err.message}`);
    }
    await sleep(500 * attempt);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function newQr(tenant) {
  tenant.qrSeq = (tenant.qrSeq ?? 0) + 1;
  return {
    event: "code",
    code: `2@MOCK-${tenant.id}-${tenant.qrSeq}-${crypto.randomBytes(16).toString("base64url")}`,
    timestamp: nowIso(),
  };
}

function tenantView(tenant) {
  return {
    id: tenant.id,
    name: tenant.name,
    device_jid: tenant.device_jid ?? "",
    webhook_url: tenant.webhook_url ?? "",
    status: tenant.status,
    last_error: tenant.last_error ?? "",
    created_at: tenant.created_at,
    updated_at: tenant.updated_at,
    live: {
      connected: !!tenant.connected,
      logged_in: !!tenant.connected,
      pairing: !!tenant.pairing,
      reconnecting: false,
      halted: !!tenant.halted,
      ...(tenant.connected ? { jid: tenant.device_jid || DEVICE_JID } : {}),
      ...(tenant.latest_qr ? { latest_qr: tenant.latest_qr } : {}),
    },
  };
}

function stopStream(tenantId, fn) {
  const set = streams.get(tenantId);
  if (!set) return;
  set.delete(fn);
  if (!set.size) streams.delete(tenantId);
}

function emitToStreams(tenantId, data) {
  const set = streams.get(tenantId);
  if (!set) return;
  for (const fn of [...set]) {
    try {
      fn(data);
    } catch {
      /* ignore closed streams */
    }
  }
}

function schedulePairing(tenant) {
  if (tenant.pairingTimer || tenant.connected) return;
  tenant.pairing = true;
  tenant.status = "pairing";
  tenant.updated_at = nowIso();
  const startedAt = Date.now();
  deliverWebhook(tenant, "session.status", { status: "pairing", last_error: "", device_jid: "" });

  tenant.pairingTimer = setInterval(() => {
    if (!tenant.pairing) return;
    tenant.latest_qr = newQr(tenant);
    emitToStreams(tenant.id, { event: "code", code: tenant.latest_qr.code, timestamp: tenant.latest_qr.timestamp });
  }, QR_ROTATE_MS);
  tenant.connectTimer = setTimeout(() => {
    if (tenant.pairingTimer) clearInterval(tenant.pairingTimer);
    tenant.pairingTimer = null;
    if (!tenant.pairing) return;
    tenant.pairing = false;
    tenant.connected = true;
    tenant.halted = false;
    tenant.status = "connected";
    tenant.last_error = "";
    tenant.device_jid = DEVICE_JID;
    tenant.latest_qr = null;
    tenant.updated_at = nowIso();
    log(`tenant ${tenant.id} simulated scan succeeded (connected)`);
    deliverWebhook(tenant, "session.status", { status: "connected", last_error: "", device_jid: DEVICE_JID });
    emitToStreams(tenant.id, { event: "success", message: "paired" });
  }, PAIR_DELAY_SECONDS * 1000);
  // Emit the first code right away so the UI has something instantly.
  tenant.latest_qr = newQr(tenant);
  emitToStreams(tenant.id, { event: "code", code: tenant.latest_qr.code, timestamp: tenant.latest_qr.timestamp });
}

function simulateReceipts(tenant, waMessageId, to) {
  if (!RECEIPTS) return;
  const chatJid = `${String(to).replace(/[^0-9]/g, "")}@s.whatsapp.net`;
  setTimeout(() => {
    deliverWebhook(tenant, "message.receipt", {
      message_ids: [waMessageId],
      receipt_type: "delivered",
      chat_jid: chatJid,
      sender_jid: chatJid,
      is_group: false,
      receipt_ts: nowIso(),
    });
  }, 1200);
  setTimeout(() => {
    deliverWebhook(tenant, "message.receipt", {
      message_ids: [waMessageId],
      receipt_type: "read",
      chat_jid: chatJid,
      sender_jid: chatJid,
      is_group: false,
      receipt_ts: nowIso(),
    });
  }, 3500);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 30 * 1024 * 1024) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

// ---------------------------------------------------------------------------
// neon-baileys style API (used when GATEWAY_PROVIDER=neon-baileys in dev)
// ---------------------------------------------------------------------------
const MOCK_CONTACTS = [
  { id: "2348012345678@s.whatsapp.net", name: "Ada Lovelace", notify: "Ada" },
  { id: "2348098765432@s.whatsapp.net", name: "Chinedu Okafor", notify: "Chinedu" },
  { id: "2347011223344@s.whatsapp.net", name: "Fatima Bello", notify: "Fatima" },
  { id: "2348123456789@s.whatsapp.net", name: "Tunde Adeyemi", notify: "Tunde" },
];
/** @type {Map<string, { size: number }>} */
const mockMedia = new Map();
/** @type {Array<any>} */
const statusLog = [];

function ensureNeonTenant(id) {
  let tenant = tenants.get(id);
  if (!tenant) {
    tenant = {
      id,
      name: id,
      webhook_url: "",
      status: "unpaired",
      last_error: "",
      device_jid: "",
      connected: false,
      pairing: false,
      halted: false,
      created_at: nowIso(),
      updated_at: nowIso(),
      latest_qr: null,
      pairingTimer: null,
    };
    tenants.set(id, tenant);
  }
  return tenant;
}

function neonState(tenant) {
  return tenant.connected ? "open" : tenant.pairing ? "connecting" : "close";
}

function normalizeMockJid(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.includes("@")) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  return digits ? `${digits}@s.whatsapp.net` : "";
}

async function handleNeonApi(req, res, url, rawBody) {
  const pathname = url.pathname;
  const method = req.method ?? "GET";

  if (pathname === "/api/status" && method === "GET") {
    const tenant = ensureNeonTenant(String(url.searchParams.get("session") ?? "").trim());
    return sendJson(res, 200, {
      session: tenant.id,
      state: neonState(tenant),
      connected: !!tenant.connected,
      hasCredentials: !!tenant.connected,
      user: tenant.connected ? { id: tenant.device_jid || DEVICE_JID } : null,
      qr: tenant.latest_qr?.code ?? null,
      hasQr: !!tenant.latest_qr,
      lastDisconnectReason: tenant.last_error || undefined,
    });
  }

  if (pathname === "/api/sessions" && method === "GET") {
    return sendJson(res, 200, {
      sessions: [...tenants.values()].map((t) => ({
        session: t.id,
        state: neonState(t),
        connected: !!t.connected,
        hasCredentials: !!t.connected,
        user: t.connected ? { id: t.device_jid || DEVICE_JID } : null,
      })),
    });
  }

  if (pathname === "/api/auth/qr" && method === "GET") {
    const tenant = ensureNeonTenant(String(url.searchParams.get("session") ?? "").trim());
    if (tenant.connected) return sendJson(res, 200, { state: "open" });
    schedulePairing(tenant);
    return sendJson(res, 200, {
      state: "connecting",
      qr: tenant.latest_qr?.code ?? null,
      qrDataUrl: null,
    });
  }

  if (pathname === "/api/auth/pairing-code" && method === "POST") {
    let data = {};
    try {
      data = JSON.parse(rawBody.toString("utf8") || "{}");
    } catch {
      return sendJson(res, 400, { error: "invalid JSON" });
    }
    const tenant = ensureNeonTenant(String(data.sessionId ?? "").trim());
    if (!tenant.connected) schedulePairing(tenant);
    return sendJson(res, 200, { pairingCode: `${PHONE.slice(-4)}-MOCK` });
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    let data = {};
    try {
      data = JSON.parse(rawBody.toString("utf8") || "{}");
    } catch {
      return sendJson(res, 400, { error: "invalid JSON" });
    }
    const tenant = ensureNeonTenant(String(data.sessionId ?? "").trim());
    if (tenant.pairingTimer) clearInterval(tenant.pairingTimer);
    if (tenant.connectTimer) clearTimeout(tenant.connectTimer);
    tenant.pairingTimer = null;
    tenant.connectTimer = null;
    tenant.connected = false;
    tenant.pairing = false;
    tenant.halted = true;
    tenant.status = "logged_out";
    tenant.device_jid = "";
    tenant.latest_qr = null;
    tenant.updated_at = nowIso();
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/contacts" && method === "GET") {
    const session = String(url.searchParams.get("session") ?? "").trim();
    ensureNeonTenant(session);
    const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
    const contacts = MOCK_CONTACTS.filter(
      (c) =>
        !search ||
        c.id.toLowerCase().includes(search) ||
        c.name.toLowerCase().includes(search) ||
        c.notify.toLowerCase().includes(search),
    );
    return sendJson(res, 200, { session, count: contacts.length, contacts });
  }

  if (pathname === "/api/profile-photos" && method === "POST") {
    return sendJson(res, 200, { photos: {} });
  }

  if (pathname === "/api/groups" && method === "GET") {
    return sendJson(res, 200, { groups: [] });
  }

  if (pathname === "/api/media/upload" && method === "POST") {
    const raw = rawBody.toString("utf8");
    const sessionMatch = /name="sessionId"\r?\n\r?\n([^\r\n]+)/.exec(raw);
    const session = sessionMatch?.[1]?.trim() ?? "";
    const mediaKey = `mock/${session || "session"}/${crypto.randomUUID()}`;
    mockMedia.set(mediaKey, { size: rawBody.length });
    return sendJson(res, 200, { mediaKey, size: rawBody.length });
  }

  if (pathname === "/api/status/send" && method === "POST") {
    let data;
    try {
      data = JSON.parse(rawBody.toString("utf8") || "{}");
    } catch {
      return sendJson(res, 400, { error: "invalid JSON body", code: "invalid_request", outcome: "not_sent" });
    }
    const tenant = ensureNeonTenant(String(data.sessionId ?? "").trim());
    if (!tenant.connected) {
      return sendJson(res, 409, { error: "session is not connected", code: "session_not_connected", outcome: "not_sent" });
    }
    const type = String(data.type ?? "text");
    if (!["text", "image", "video"].includes(type)) {
      return sendJson(res, 400, { error: "unsupported status type", code: "invalid_request", outcome: "not_sent" });
    }
    if (type === "text" && !String(data.text ?? "").trim()) {
      return sendJson(res, 400, { error: "`text` is required for text statuses", code: "invalid_request", outcome: "not_sent" });
    }
    if (type !== "text" && !data.mediaKey && !data.mediaUrl) {
      return sendJson(res, 400, { error: "`mediaKey` is required for media statuses", code: "invalid_request", outcome: "not_sent" });
    }
    const explicit = Array.isArray(data.statusJidList) && data.statusJidList.length > 0;
    const recipients = explicit
      ? data.statusJidList.map(normalizeMockJid).filter(Boolean)
      : MOCK_CONTACTS.map((c) => c.id);
    const messageId = `MOCK-STATUS-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    const entry = {
      messageId,
      session: tenant.id,
      type,
      text: data.text ?? null,
      caption: data.caption ?? null,
      backgroundColor: data.backgroundColor ?? null,
      font: typeof data.font === "number" ? data.font : null,
      mediaKey: data.mediaKey ?? null,
      statusJidListProvided: explicit,
      recipients,
      createdAt: nowIso(),
    };
    statusLog.unshift(entry);
    if (statusLog.length > 50) statusLog.length = 50;
    log(
      `STATUS sent ${messageId} type=${type} audience=${explicit ? `explicit (${recipients.length})` : `all contacts (${recipients.length})`} -> ${recipients.join(", ")}`,
    );
    return sendJson(res, 200, { success: true, session: tenant.id, messageId, result: { key: { id: messageId } } });
  }

  if (pathname === "/api/dev/statuses" && method === "GET") {
    return sendJson(res, 200, { statuses: statusLog });
  }

  if (pathname === "/api/messages/send" && method === "POST") {
    let data;
    try {
      data = JSON.parse(rawBody.toString("utf8") || "{}");
    } catch {
      return sendJson(res, 400, { error: "invalid JSON body", code: "invalid_request", outcome: "not_sent" });
    }
    const tenant = ensureNeonTenant(String(data.sessionId ?? "").trim());
    if (!tenant.connected) {
      return sendJson(res, 409, { error: "session is not connected", code: "session_not_connected", outcome: "not_sent" });
    }
    const to = normalizeMockJid(data.to);
    if (!to) {
      return sendJson(res, 400, { error: "to is required", code: "invalid_recipient", outcome: "not_sent" });
    }
    const messageId = `MOCK-MSG-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    log(`sent ${data.type ?? "text"} ${messageId} -> ${to} (session ${tenant.id})`);
    return sendJson(res, 200, { success: true, session: tenant.id, messageId, result: { key: { id: messageId } } });
  }

  return null;
}

async function handleSend(req, res, tenant, rawBody, isMedia) {
  if (!tenant.connected) {
    return sendJson(res, 409, { error: "tenant session is not connected", code: "session_not_connected", outcome: "not_sent" });
  }
  const key = req.headers["idempotency-key"];
  const idemKey = typeof key === "string" && key ? `${tenant.id}:${key}` : null;
  if (idemKey && idempotency.has(idemKey)) {
    const entry = idempotency.get(idemKey);
    if (entry.inFlight) {
      return sendJson(res, 409, { error: "a send with this Idempotency-Key is already in progress", code: "send_in_progress", outcome: "unknown" });
    }
    return sendJson(res, entry.status, entry.body);
  }

  let to = "";
  let text = "";
  let kind = "text";
  if (isMedia) {
    const raw = rawBody.toString("utf8");
    const toMatch = /name="to"\r?\n\r?\n([^\r\n]+)/.exec(raw);
    const kindMatch = /name="kind"\r?\n\r?\n([^\r\n]+)/.exec(raw);
    to = toMatch?.[1]?.trim() ?? "";
    kind = kindMatch?.[1]?.trim() ?? "document";
  } else {
    try {
      const data = JSON.parse(rawBody.toString("utf8"));
      to = String(data.to ?? "");
      text = String(data.text ?? "");
    } catch {
      return sendJson(res, 400, { error: "invalid JSON body", code: "invalid_request", outcome: "not_sent" });
    }
  }
  if (!to.replace(/[^0-9]/g, "")) {
    return sendJson(res, 400, { error: "to is required", code: "invalid_recipient", outcome: "not_sent" });
  }
  if (!isMedia && !text.trim()) {
    return sendJson(res, 400, { error: "text is required", code: "invalid_request", outcome: "not_sent" });
  }

  if (idemKey) idempotency.set(idemKey, { inFlight: true });
  await sleep(SEND_DELAY_MS);
  const waMessageId = `MOCK-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
  const body = { ok: true, wa_message_id: waMessageId, to, ...(isMedia ? { kind } : {}), status: "sent" };
  if (idemKey) idempotency.set(idemKey, { inFlight: false, status: 200, body });
  log(`sent ${isMedia ? kind : "text"} ${waMessageId} -> ${to} (tenant ${tenant.id})`);
  simulateReceipts(tenant, waMessageId, to);
  return sendJson(res, 200, body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = url.pathname;

    if (pathname === "/healthz" || pathname === "/readyz") return sendJson(res, 200, { ok: true });
    if ((pathname.startsWith("/v1/") || pathname.startsWith("/api/")) && req.headers["x-api-key"] !== API_KEY) {
      return sendJson(res, 401, { error: "invalid or missing API key" });
    }

    if (pathname.startsWith("/api/")) {
      const raw = req.method === "GET" || req.method === "HEAD" ? Buffer.alloc(0) : await readBody(req);
      const handled = await handleNeonApi(req, res, url, raw);
      if (handled !== null) return;
      return sendJson(res, 404, { error: "not found" });
    }

    // POST /v1/tenants
    if (pathname === "/v1/tenants" && req.method === "POST") {
      const raw = await readBody(req);
      let data;
      try {
        data = JSON.parse(raw.toString("utf8"));
      } catch {
        return sendJson(res, 400, { error: "invalid JSON" });
      }
      const id = String(data.id ?? "").trim();
      if (!id || id.length > 64) return sendJson(res, 400, { error: "id is required" });
      let tenant = tenants.get(id);
      if (!tenant) {
        tenant = {
          id,
          name: data.name ?? "",
          webhook_url: data.webhook_url ?? "",
          status: "unpaired",
          last_error: "",
          device_jid: "",
          connected: false,
          pairing: false,
          halted: false,
          created_at: nowIso(),
          updated_at: nowIso(),
          latest_qr: null,
          pairingTimer: null,
        };
        tenants.set(id, tenant);
      } else {
        if (data.name !== undefined) tenant.name = data.name;
        if (data.webhook_url !== undefined) tenant.webhook_url = data.webhook_url;
        tenant.updated_at = nowIso();
      }
      return sendJson(res, 200, tenantView(tenant));
    }

    // GET /v1/tenants
    if (pathname === "/v1/tenants" && req.method === "GET") {
      return sendJson(res, 200, { tenants: [...tenants.values()].map(tenantView) });
    }

    const tenantMatch = /^\/v1\/tenants\/([^/]+)(?:\/(.*))?$/.exec(pathname);
    if (!tenantMatch) return sendJson(res, 404, { error: "not found" });
    const tenantId = decodeURIComponent(tenantMatch[1]);
    const rest = tenantMatch[2] ?? "";
    const tenant = tenants.get(tenantId);
    if (!tenant) return sendJson(res, 404, { error: "tenant not found" });

    if (rest === "" && req.method === "GET") {
      return sendJson(res, 200, tenantView(tenant));
    }

    if (rest === "pair/qr" && req.method === "POST") {
      if (tenant.connected) return sendJson(res, 200, { tenant_id: tenant.id, already_connected: true });
      schedulePairing(tenant);
      return sendJson(res, 200, { tenant_id: tenant.id, already_connected: false, qr: tenant.latest_qr });
    }

    if (rest === "pair/qr/stream" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      const send = (data) => {
        try {
          res.write(`data: ${JSON.stringify(data)}\n\n`);
        } catch {
          /* ignore */
        }
      };
      if (tenant.connected) {
        send({ event: "success", message: "already connected" });
        res.end();
        return;
      }
      schedulePairing(tenant);
      send(tenant.latest_qr);
      if (!streams.has(tenant.id)) streams.set(tenant.id, new Set());
      const listener = (data) => {
        send(data);
        if (data.event === "success" || data.event === "timeout") {
          stopStream(tenant.id, listener);
          try {
            res.end();
          } catch {
            /* ignore */
          }
        }
      };
      streams.get(tenant.id).add(listener);
      req.on("close", () => stopStream(tenant.id, listener));
      return;
    }

    if (rest === "reconnect" && req.method === "POST") {
      if (tenant.halted || tenant.status === "logged_out" || !tenant.device_jid) {
        return sendJson(res, 200, { ok: false, error: "re-pairing required" });
      }
      tenant.connected = true;
      tenant.status = "connected";
      tenant.last_error = "";
      tenant.updated_at = nowIso();
      deliverWebhook(tenant, "session.status", { status: "connected", last_error: "", device_jid: tenant.device_jid });
      return sendJson(res, 200, { ok: true });
    }

    if (rest === "session" && req.method === "DELETE") {
      if (tenant.pairingTimer) {
        clearInterval(tenant.pairingTimer);
        tenant.pairingTimer = null;
      }
      if (tenant.connectTimer) {
        clearTimeout(tenant.connectTimer);
        tenant.connectTimer = null;
      }
      tenant.connected = false;
      tenant.pairing = false;
      tenant.halted = true;
      tenant.status = "logged_out";
      tenant.last_error = "Logged out";
      tenant.latest_qr = null;
      tenant.device_jid = "";
      tenant.updated_at = nowIso();
      deliverWebhook(tenant, "session.status", { status: "logged_out", last_error: "Logged out", device_jid: "" });
      emitToStreams(tenant.id, { event: "timeout" });
      return sendJson(res, 200, { ok: true });
    }

    if (rest === "messages" && req.method === "POST") {
      const raw = await readBody(req);
      return handleSend(req, res, tenant, raw, false);
    }

    if (rest === "messages/media" && req.method === "POST") {
      const raw = await readBody(req);
      return handleSend(req, res, tenant, raw, true);
    }

    return sendJson(res, 404, { error: "not found" });
  } catch (err) {
    log("request error", err);
    if (!res.headersSent) sendJson(res, 500, { error: "internal error" });
    else res.end();
  }
});

server.listen(PORT, "127.0.0.1", () => {
  log(`listening on http://127.0.0.1:${PORT} (api key: ${API_KEY}, auto-connect after ${PAIR_DELAY_SECONDS}s, receipts ${RECEIPTS ? "on" : "off"})`);
});
