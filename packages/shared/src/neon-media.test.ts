import { afterEach, expect, it, vi } from "vitest";
import { neonMedia } from "./neon-media";

const key = "ws/abcdef/attachment.mp3";
const env = {
  NEON_STORAGE_ENDPOINT: "https://storage.example.org",
  NEON_STORAGE_REGION: "us-east-2",
  NEON_STORAGE_ID: "test",
  NEON_STORAGE_SECRET: "test",
};
afterEach(() => vi.unstubAllGlobals());

it("treats missing objects as deleted and refuses invalid deletion paths", async () => {
  const fetcher = vi.fn(async (_request: Request) => new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetcher);
  const store = neonMedia(env);
  await store.delete(key);
  await expect(store.delete("ws/abcdef/../file")).rejects.toThrow("Invalid workspace");
  expect(fetcher.mock.calls.map(([req]) => req.method)).toEqual(["DELETE"]);
});

it("uses Workers-compatible redirects and rejects redirected uploads and reads", async () => {
  const fetcher = vi.fn(async (_request: Request) => Response.redirect("https://other.example.org/", 307));
  vi.stubGlobal("fetch", fetcher);
  const store = neonMedia(env);
  await expect(store.put(key, new ArrayBuffer(4), "audio/mpeg")).rejects.toThrow("PUT failed (307)");
  await expect(store.get(key)).rejects.toThrow("GET failed (307)");
  expect(fetcher.mock.calls.map(([req]) => req.redirect)).toEqual(["manual", "manual"]);
});
