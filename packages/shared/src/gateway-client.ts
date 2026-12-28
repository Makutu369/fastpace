export interface GatewayConfig {
  url: string;
  apiKey?: string;
  accessClientId?: string;
  accessClientSecret?: string;
  timeoutMs?: number;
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
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;

  constructor(config: GatewayConfig) {
    this.url = config.url.replace(/\/+$/, "");
    this.timeoutMs = config.timeoutMs ?? 30000;
    this.headers = {};
    if (config.apiKey) this.headers["X-API-Key"] = config.apiKey;
    if (config.accessClientId) this.headers["CF-Access-Client-Id"] = config.accessClientId;
    if (config.accessClientSecret) this.headers["CF-Access-Client-Secret"] = config.accessClientSecret;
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
    const res = await this.request("/v1/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name: input.name, webhook_url: input.webhookUrl ?? "" }),
    });
    return this.jsonOrThrow(res, "tenant setup");
  }

  async getTenant(id: string): Promise<GatewayTenant> {
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}`);
    return this.jsonOrThrow(res, "tenant lookup");
  }

  async listTenants(): Promise<{ tenants?: GatewayTenant[] } | GatewayTenant[]> {
    const res = await this.request("/v1/tenants");
    return this.jsonOrThrow(res, "tenant list");
  }

  async pairQR(id: string): Promise<{ tenant_id: string; already_connected?: boolean; qr?: any }> {
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/pair/qr`, { method: "POST" }, 25000);
    return this.jsonOrThrow(res, "QR pairing");
  }

  async pairQRStream(id: string): Promise<Response> {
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
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/pair/phone`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    return this.jsonOrThrow(res, "phone pairing");
  }

  async reconnect(id: string): Promise<any> {
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/reconnect`, { method: "POST" });
    return this.jsonOrThrow(res, "reconnect");
  }

  async logout(id: string): Promise<any> {
    const res = await this.request(`/v1/tenants/${encodeURIComponent(id)}/session`, { method: "DELETE" });
    return this.jsonOrThrow(res, "logout");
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
        waMessageId: data?.wa_message_id,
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
      res = await this.request(
        `/v1/tenants/${encodeURIComponent(tenantId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
          body: JSON.stringify({ to: input.to, text: input.text }),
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

  async sendMedia(
    tenantId: string,
    input: GatewayMediaInput & { idempotencyKey: string },
  ): Promise<GatewaySendResult> {
    if (!isFormData()) {
      return { ok: false, status: 0, outcome: "not_sent", code: "media_unsupported", error: "FormData unavailable" };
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
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
}): GatewayClient {
  if (!env.GATEWAY_URL) {
    throw new GatewayError("WhatsApp gateway is not configured (GATEWAY_URL missing)", 503, "gateway_not_configured");
  }
  return new GatewayClient({
    url: env.GATEWAY_URL,
    apiKey: env.GATEWAY_API_KEY,
    accessClientId: env.CF_ACCESS_CLIENT_ID,
    accessClientSecret: env.CF_ACCESS_CLIENT_SECRET,
  });
}
