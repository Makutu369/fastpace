export interface GatewayConfig {
  url: string;
  apiKey?: string;
  accessClientId?: string;
  accessClientSecret?: string;
  timeoutMs?: number;
  provider?: "legacy" | "neon-baileys";
}

export interface GatewaySendResult {
  ok: boolean;
  status: number;
  waMessageId?: string;
  outcome: "sent" | "not_sent" | "unknown";
  code?: string;
  error?: string;
}

export class GatewayError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 502, code?: string) {
    super(message);
    this.name = "GatewayError";
    this.status = status;
    this.code = code;
  }
}

export interface GatewayTenant {
  id: string;
  name?: string;
  status?: string;
  last_error?: string;
  device_jid?: string | null;
  live?: {
    connected?: boolean;
    logged_in?: boolean;
    pairing?: boolean;
    reconnecting?: boolean;
    halted?: boolean;
    jid?: string;
    latest_qr?: unknown;
  };
}

export interface GatewayMediaInput {
  to: string;
  kind: "image" | "video" | "audio" | "document";
  mimeType: string;
  fileName: string;
  caption?: string;
  data: Blob | ArrayBuffer | Uint8Array;
}

function isFormData(): boolean {
  return typeof FormData !== "undefined";
}

export class GatewayClient {
  readonly url: string;
  readonly provider: "legacy" | "neon-baileys";
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;

  constructor(config: GatewayConfig) {
    this.url = config.url.replace(/\/+$/, "");
    this.provider =
      config.provider ??
      (this.url.includes("neon.tech") ? "neon-baileys" : "legacy");
    this.timeoutMs = config.timeoutMs ?? 30000;
    this.headers = {};
    if (config.apiKey) this.headers["X-API-Key"] = config.apiKey;
    if (config.accessClientId) this.headers["CF-Access-Client-Id"] = config.accessClientId;
    if (config.accessClientSecret) this.headers["CF-Access-Client-Secret"] = config.accessClientSecret;
  }

  private get isNeonBaileys(): boolean {
    return this.provider === "neon-baileys";
  }

  private mapNeonSession(data: any, fallbackId?: string): GatewayTenant {
    const id = data?.session || fallbackId || "";
    const hasSavedAuth = Boolean(data?.hasCredentials || data?.registered);
    const connected = Boolean(data?.connected || data?.state === "open" || hasSavedAuth);
    const jid = data?.user?.id || null;
    return {
      id,
      status: connected ? "connected" : data?.state || "disconnected",
      last_error: data?.lastDisconnectReason ?? undefined,
      device_jid: jid,
      live: {
        connected,
        logged_in: connected,
        pairing: !hasSavedAuth && (data?.state === "connecting" || Boolean(data?.hasQr)),
        reconnecting: data?.state === "connecting",
        halted: false,
        jid: jid ?? undefined,
      },
    };
  }

  private async request(path: string, init: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`${this.url}${path}`, {
        ...init,
        headers: { ...this.headers, ...(init.headers as Record<string, string> | undefined) },
        signal: controller.signal,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new GatewayError(`WhatsApp gateway unreachable: ${message}`, 502, "gateway_unreachable");
    } finally {
      clearTimeout(timer);
    }
  }

  private async jsonOrThrow(res: Response, action: string): Promise<any> {
    let data: any = null;
    const text = await res.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      throw new GatewayError(
        data?.error || data?.message || `Gateway ${action} failed (${res.status})`,
        res.status,
        data?.code,
      );
    }
    return data;
  }

  async upsertTenant(id: string, input: { name: string; webhookUrl?: string }): Promise<GatewayTenant> {
    if (this.isNeonBaileys) {
      // neon-baileys creates tenant sessions lazily on first API call.
      return { id, name: input.name, status: "unpaired" };
    }
    const res = await this.request("/v1/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name: input.name, webhook_url: input.webhookUrl ?? "" }),
    });
    return this.jsonOrThrow(res, "tenant setup");
  }

  async getTenant(id: string): Promise<GatewayTenant> {
    if (this.isNeonBaileys) {
      const res = await this.request(`/api/status?session=${encodeURIComponent(id)}`);
      const data = await this.jsonOrThrow(res, "session status");
      return this.mapNeonSession(data, id);
    }
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}`);
    return this.jsonOrThrow(res, "tenant lookup");
  }

  async listTenants(): Promise<{ tenants?: GatewayTenant[] } | GatewayTenant[]> {
    if (this.isNeonBaileys) {
      const res = await this.request("/api/sessions");
      const data = await this.jsonOrThrow(res, "session list");
      const sessions = Array.isArray(data?.sessions) ? data.sessions : [];
      return { tenants: sessions.map((s: any) => this.mapNeonSession(s)) };
    }
    const res = await this.request("/v1/tenants");
    return this.jsonOrThrow(res, "tenant list");
  }

  async pairQR(id: string): Promise<{ tenant_id: string; already_connected?: boolean; qr?: any }> {
    if (this.isNeonBaileys) {
      const res = await this.request(`/api/auth/qr?session=${encodeURIComponent(id)}`, {}, 35000);
      const data = await this.jsonOrThrow(res, "QR pairing");
      if (data?.state === "open") {
        return { tenant_id: id, already_connected: true };
      }
      return {
        tenant_id: id,
        already_connected: false,
        qr: {
          event: data?.qr ? "code" : "waiting",
          code: data?.qr ?? null,
          qr_data_url: data?.qrDataUrl ?? null,
        },
      };
    }
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/pair/qr`, { method: "POST" }, 25000);
    return this.jsonOrThrow(res, "QR pairing");
  }

  async pairQRStream(id: string): Promise<Response> {
    if (this.isNeonBaileys) {
      const result = await this.pairQR(id);
      const encoder = new TextEncoder();
      const send = (controller: ReadableStreamDefaultController<Uint8Array>, payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      const initialEvent = result.already_connected
        ? { event: "success" }
        : result.qr ?? { event: "waiting" };

      const stream = new ReadableStream<Uint8Array>({
        start: async (controller) => {
          send(controller, initialEvent);
          if (result.already_connected) {
            controller.close();
            return;
          }
          // Keep the SSE stream alive while polling neon-baileys until paired or timed out.
          const maxPolls = 60; // ~2 minutes at 2s intervals
          for (let i = 0; i < maxPolls; i++) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            try {
              const status = await this.getTenant(id);
              if (status.live?.connected || status.status === "connected") {
                send(controller, { event: "success" });
                controller.close();
                return;
              }
            } catch {
              // Ignore transient polling errors while waiting for scan.
            }
            // Send a comment heartbeat so proxies/browsers keep the connection open.
            controller.enqueue(encoder.encode(": keepalive\n\n"));
          }
          send(controller, { event: "timeout" });
          controller.close();
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/pair/qr/stream`, {
      headers: { Accept: "text/event-stream" },
    });
    if (!res.ok) {
      const data = await res.text().catch(() => "");
      throw new GatewayError(`Gateway QR stream failed (${res.status}): ${data.slice(0, 200)}`, res.status);
    }
    return res;
  }

  async pairPhone(id: string, phone: string): Promise<{ underlying: string; pairing_code?: string; tenant_id?: string }> {
    if (this.isNeonBaileys) {
      const res = await this.request("/api/auth/pairing-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: id, phoneNumber: phone }),
      });
      const data = await this.jsonOrThrow(res, "phone pairing");
      return { underlying: id, pairing_code: data?.pairingCode, tenant_id: id };
    }
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/pair/phone`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    return this.jsonOrThrow(res, "phone pairing");
  }

  async reconnect(id: string): Promise<any> {
    if (this.isNeonBaileys) {
      // neon-baileys auto-reconnects on demand when calling any WA endpoint.
      return this.getTenant(id);
    }
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/reconnect`, { method: "POST" });
    return this.jsonOrThrow(res, "reconnect");
  }

  async logout(id: string): Promise<any> {
    if (this.isNeonBaileys) {
      const res = await this.request("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: id }),
      });
      return this.jsonOrThrow(res, "logout");
    }
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/session`, { method: "DELETE" });
    return this.jsonOrThrow(res, "logout");
  }

  async listContacts(
    id: string,
    opts?: { search?: string; refresh?: boolean },
  ): Promise<{ contacts: Array<{ id: string; name?: string | null; notify?: string | null; verifiedName?: string | null }> }> {
    if (!this.isNeonBaileys) {
      return { contacts: [] };
    }
    const params = new URLSearchParams({ session: id });
    if (opts?.search) params.set("search", opts.search);
    if (opts?.refresh) params.set("refresh", "true");
    const res = await this.request(`/api/contacts?${params.toString()}`, {}, 35000);
    const data = await this.jsonOrThrow(res, "contacts list");
    return { contacts: Array.isArray(data?.contacts) ? data.contacts : [] };
  }

  async listGroups(
    id: string,
    opts?: { search?: string; refresh?: boolean },
  ): Promise<{ groups: Array<{ id: string; subject: string; desc?: string | null; owner?: string | null; participantCount?: number }> }> {
    if (!this.isNeonBaileys) {
      return { groups: [] };
    }
    const params = new URLSearchParams({ session: id });
    if (opts?.search) params.set("search", opts.search);
    if (opts?.refresh) params.set("refresh", "true");
    const res = await this.request(`/api/groups?${params.toString()}`, {}, 35000);
    const data = await this.jsonOrThrow(res, "groups list");
    return { groups: Array.isArray(data?.groups) ? data.groups : [] };
  }

  async sendStatus(
    tenantId: string,
    input: {
      type: "text" | "image" | "video";
      text?: string;
      caption?: string;
      backgroundColor?: string;
      font?: number;
      recipients?: string[];
      media?: { data: Blob | ArrayBuffer | Uint8Array; mimeType: string; fileName: string };
    },
  ): Promise<GatewaySendResult> {
    if (!this.isNeonBaileys) {
      return { ok: false, status: 501, outcome: "not_sent", code: "status_unsupported", error: "Status posting requires the Neon Baileys gateway." };
    }
    let res: Response;
    let raw = "";
    try {
      let mediaKey: string | undefined;
      if (input.media) {
        const uploadForm = new FormData();
        uploadForm.set("sessionId", tenantId);
        const bytes = input.media.data instanceof Blob ? input.media.data : new Blob([input.media.data as any], { type: input.media.mimeType });
        uploadForm.set("file", bytes, input.media.fileName || "status");
        const uploadRes = await this.request("/api/media/upload", { method: "POST", body: uploadForm }, 120000);
        const uploadData = await this.jsonOrThrow(uploadRes, "status media upload");
        mediaKey = uploadData?.mediaKey;
      }
      res = await this.request(
        "/api/status/send",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: tenantId,
            type: input.type,
            ...(input.text ? { text: input.text } : {}),
            ...(input.caption ? { caption: input.caption } : {}),
            ...(input.backgroundColor ? { backgroundColor: input.backgroundColor } : {}),
            ...(typeof input.font === "number" ? { font: input.font } : {}),
            ...(input.recipients?.length ? { statusJidList: input.recipients } : {}),
            ...(mediaKey ? { mediaKey } : {}),
          }),
        },
        60000,
      );
      raw = await res.text();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, status: 0, outcome: "unknown", code: "gateway_unreachable", error: message };
    }
    return this.parseSendResponse(res, raw);
  }

  private parseSendResponse(res: Response, rawText: string): GatewaySendResult {
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    if (res.ok) {
      return {
        ok: true,
        status: res.status,
        waMessageId: data?.wa_message_id ?? data?.messageId,
        outcome: "sent",
      };
    }
    const outcome: GatewaySendResult["outcome"] =
      data?.outcome === "not_sent" ? "not_sent" : data?.outcome === "sent" ? "sent" : "unknown";
    return {
      ok: false,
      status: res.status,
      outcome,
      code: data?.code || (res.status === 409 ? "session_not_connected" : res.status === 400 ? "invalid_request" : "send_failed"),
      error: data?.error || data?.message || `Gateway send failed (${res.status})`,
    };
  }

  async sendText(
    tenantId: string,
    input: { to: string; text: string; idempotencyKey: string },
  ): Promise<GatewaySendResult> {
    let res: Response;
    let raw = "";
    try {
      if (this.isNeonBaileys) {
        const isGroup = input.to.endsWith("@g.us");
        res = await this.request(
          isGroup ? "/api/groups/send" : "/api/messages/send",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              isGroup
                ? { sessionId: tenantId, groupJid: input.to, type: "text", text: input.text }
                : { sessionId: tenantId, to: input.to, type: "text", text: input.text },
            ),
          },
          60000,
        );
      } else {
        res = await this.request(
          `/v1/tenants/${encodeURIComponent(tenantId)}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
            body: JSON.stringify({ to: input.to, text: input.text }),
          },
          60000,
        );
      }
      raw = await res.text();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, status: 0, outcome: "unknown", code: "gateway_unreachable", error: message };
    }
    return this.parseSendResponse(res, raw);
  }

  async sendMedia(
    tenantId: string,
    input: GatewayMediaInput & { idempotencyKey: string },
  ): Promise<GatewaySendResult> {
    if (!isFormData()) {
      return { ok: false, status: 0, outcome: "not_sent", code: "media_unsupported", error: "FormData unavailable" };
    }
    if (this.isNeonBaileys) {
      let res: Response;
      let raw = "";
      try {
        const uploadForm = new FormData();
        uploadForm.set("sessionId", tenantId);
        const bytes = input.data instanceof Blob ? input.data : new Blob([input.data as any], { type: input.mimeType });
        uploadForm.set("file", bytes, input.fileName || "file");
        const uploadRes = await this.request(
          "/api/media/upload",
          { method: "POST", body: uploadForm },
          120000,
        );
        const uploadData = await this.jsonOrThrow(uploadRes, "media upload");
        const isGroup = input.to.endsWith("@g.us");
        res = await this.request(
          isGroup ? "/api/groups/send" : "/api/messages/send",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: tenantId,
              ...(isGroup ? { groupJid: input.to } : { to: input.to }),
              type: input.kind,
              mediaKey: uploadData?.mediaKey,
              caption: input.caption,
              mimetype: input.mimeType,
              fileName: input.fileName,
            }),
          },
          60000,
        );
        raw = await res.text();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, status: 0, outcome: "unknown", code: "gateway_unreachable", error: message };
      }
      return this.parseSendResponse(res, raw);
    }
    const form = new FormData();
    form.set("to", input.to);
    form.set("kind", input.kind);
    if (input.caption) form.set("caption", input.caption);
    const bytes = input.data instanceof Blob ? input.data : new Blob([input.data as any], { type: input.mimeType });
    form.set("file", bytes, input.fileName || "file");
    let res: Response;
    let raw = "";
    try {
      res = await this.request(
        `/v1/tenants/${encodeURIComponent(tenantId)}/messages/media`,
        {
          method: "POST",
          headers: { "Idempotency-Key": input.idempotencyKey },
          body: form,
        },
        120000,
      );
      raw = await res.text();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, status: 0, outcome: "unknown", code: "gateway_unreachable", error: message };
    }
    return this.parseSendResponse(res, raw);
  }
}

export function createGatewayClient(env: {
  GATEWAY_URL?: string;
  GATEWAY_API_KEY?: string;
  GATEWAY_PROVIDER?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
}): GatewayClient {
  if (!env.GATEWAY_URL) {
    throw new GatewayError("WhatsApp gateway is not configured (GATEWAY_URL missing)", 503, "gateway_not_configured");
  }
  const provider = env.GATEWAY_PROVIDER === "neon-baileys" || env.GATEWAY_PROVIDER === "legacy"
    ? env.GATEWAY_PROVIDER
    : undefined;
  return new GatewayClient({
    url: env.GATEWAY_URL,
    apiKey: env.GATEWAY_API_KEY,
    provider,
    accessClientId: env.CF_ACCESS_CLIENT_ID,
    accessClientSecret: env.CF_ACCESS_CLIENT_SECRET,
  });
}
