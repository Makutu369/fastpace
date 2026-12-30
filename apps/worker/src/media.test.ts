import { afterEach, expect, it, vi } from "vitest";
import { GatewayClient } from "@fastpace/shared";

const key = "ws/abcdef/attachment.mp3";
afterEach(() => vi.unstubAllGlobals());

it("passes existing keys to Baileys without uploading another copy", async () => {
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ success: true, messageId: "test" }));
  vi.stubGlobal("fetch", fetcher);
  const client = new GatewayClient({ url: "https://test.neon.tech", provider: "neon-baileys" });
  await client.sendMedia("session", { to: "123", kind: "audio", mediaKey: key,
    mimeType: "audio/mpeg", fileName: "attachment.mp3", idempotencyKey: "job" });
  await client.sendStatus("session", { type: "image", idempotencyKey: "status-job", mediaKey: "ws/abcdef/image.jpg" });
  expect(fetcher.mock.calls.map(([, init]) => new Headers(init.headers).get("Idempotency-Key"))).toEqual(["job", "status-job"]);
  expect(fetcher.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(["/api/messages/send", "/api/status/send"]);
  expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init.body)).mediaKey)).toEqual([key, "ws/abcdef/image.jpg"]);
});
