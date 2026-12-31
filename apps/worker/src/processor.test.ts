import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as schema from "@fastpace/db/schema";
import { runTick } from "./processor";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const env = { GATEWAY_URL: "https://test.neon.tech" };
const now = new Date("2026-05-10T14:00:00Z");
beforeAll(async () => {
  const dir = new URL("../../../packages/db/migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(new URL(file, dir), "utf8"));
  }
  await pg.exec(`
    INSERT INTO "user" (id,name,email) VALUES ('test','test','test@example.com');
    INSERT INTO workspaces (name,owner_id) VALUES ('test','test');
    INSERT INTO whatsapp_accounts (workspace_id,label,gateway_tenant_id,status)
      SELECT id,'phone','session','connected' FROM workspaces;
  `);
}, 30000);
beforeEach(async () => {
  await pg.exec(`
    DELETE FROM scheduled_messages;
    UPDATE whatsapp_accounts SET last_sent_at=null, status='connected';
    INSERT INTO scheduled_messages (account_id,workspace_id,to_phone,body,scheduled_for)
      SELECT id,workspace_id,'+12345678901','test','2026-05-10 13:00:00+00' FROM whatsapp_accounts;
    INSERT INTO message_jobs (account_id,workspace_id,scheduled_message_id,next_attempt_at)
      SELECT account_id,workspace_id,id,scheduled_for FROM scheduled_messages;
  `);
});
afterAll(async () => pg.close());
afterEach(() => vi.unstubAllGlobals());
const state = async () => (await pg.query<{ id: string }>(`SELECT j.status job,j.outcome,m.status message,j.attempts,j.id
  FROM message_jobs j JOIN scheduled_messages m ON j.scheduled_message_id=m.id`)).rows[0];

it("claims once across concurrent ticks and records an acknowledged send", async () => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ success: true, messageId: "ack" }));
  vi.stubGlobal("fetch", send);
  await Promise.all([runTick(db, env, { now }), runTick(db, env, { now })]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][1].headers).toMatchObject({ "Idempotency-Key": (await state()).id });
  expect(await state()).toMatchObject({ job: "done", message: "sent", outcome: "sent" });
});
it.each([
  ["+12345678901", "audio", "/api/messages/send"],
  ["1234567890@g.us", "document", "/api/groups/send"],
  [null, "image", "/api/status/send"],
])("sends media via the gateway only, with the same job ID on retry (%s)", async (to, kind, path) => {
  await pg.query("UPDATE scheduled_messages SET to_phone=$1,media_kind=$2,media_key='ws/test/file'", [to, kind]);
  const send = vi.fn().mockResolvedValueOnce(Response.json({
    code: "storage_unavailable", outcome: "not_sent", error: "temporary read error",
  }, { status: 503 })).mockResolvedValueOnce(Response.json({ success: true, messageId: crypto.randomUUID() }));
  vi.stubGlobal("fetch", send);
  expect((await runTick(db, env, { now })).retried).toBe(1);
  expect((await runTick(db, env, { now: new Date(+now + 31000) })).sent).toBe(1);
  expect(send).toHaveBeenCalledTimes(2);
  const { id } = await state();
  for (const [url, init] of send.mock.calls) {
    expect(url).toBe(env.GATEWAY_URL + path);
    expect(init.headers["Idempotency-Key"]).toBe(id);
    expect(JSON.parse(init.body)).toMatchObject({ mediaKey: "ws/test/file", type: kind });
  }
});
it("stops on a confirmed missing attachment and does not send its caption alone", async () => {
  await pg.exec("UPDATE scheduled_messages SET media_kind='audio',media_key='ws/test/audio'");
  const send = vi.fn().mockResolvedValueOnce(Response.json({
    code: "media_missing", outcome: "not_sent", error: "File missing",
  }, { status: 404 }));
  vi.stubGlobal("fetch", send);
  expect((await runTick(db, env, { now })).failed).toBe(1);
  expect(await state()).toMatchObject({ job: "failed", message: "failed", outcome: "not_sent" });
  await runTick(db, env, { now: new Date(+now + 600000) });
  expect(send).toHaveBeenCalledTimes(1);
});
it.each([
  ["status_rejected", "not_sent", "failed"],
  ["send_unconfirmed", "unknown", "unknown"],
])("keeps a Status with %s out of automatic retries", async (code, outcome, status) => {
  await pg.exec("UPDATE scheduled_messages SET to_phone=null,media_kind='text'");
  const send = vi.fn().mockResolvedValueOnce(Response.json({
    code, outcome, error: "WhatsApp rejected this Status (code 479).",
  }, { status: outcome === "unknown" ? 502 : 400 }));
  vi.stubGlobal("fetch", send);
  await runTick(db, env, { now });
  await runTick(db, env, { now: new Date(+now + 600000) });
  expect(await state()).toMatchObject({ job: status, message: status, outcome });
  expect(send).toHaveBeenCalledTimes(1);
  const [post] = (await pg.query<{ sent_at: Date | null; failure_reason: string }>(
    "SELECT sent_at, failure_reason FROM scheduled_messages",
  )).rows;
  expect(post.sent_at).toBeNull();
  expect(post.failure_reason).toContain(status === "failed" ? "479" : "My Status");
});
it("does not claim an overdue job on a paused message", async () => {
  await pg.exec("UPDATE scheduled_messages SET status='paused'");
  expect((await runTick(db, env, { now })).claimed).toBe(0);
  expect(await state()).toMatchObject({ job: "pending", message: "paused" });
});
it("recovers a stale null lock without repeating an uncertain send", async () => {
  await pg.exec("UPDATE message_jobs SET status='processing',updated_at='2026-05-09';");
  expect((await runTick(db, env, { now })).staleUnknown).toBe(1);
  expect(await state()).toMatchObject({ job: "unknown", message: "unknown", outcome: "unknown" });
});
it("retries only confirmed preflight failures and rejects a malformed success", async () => {
  const send = vi.fn().mockResolvedValueOnce(Response.json({
    code: "connection_unavailable", outcome: "not_sent", error: "offline",
  }, { status: 503 })).mockResolvedValueOnce(new Response("<html>error</html>"));
  vi.stubGlobal("fetch", send);
  expect((await runTick(db, env, { now })).retried).toBe(1);
  expect(await state()).toMatchObject({ job: "retry", message: "scheduled", outcome: "not_sent" });
  expect((await runTick(db, env, { now: new Date(+now + 31000) })).unknown).toBe(1);
  expect(await state()).toMatchObject({ job: "unknown", message: "unknown", attempts: 2 });
});
it("defers a disconnected account without consuming an attempt", async () => {
  await pg.exec("UPDATE whatsapp_accounts SET status='disconnected'");
  expect((await runTick(db, env, { now })).pausedDisconnected).toBe(1);
  expect(await state()).toMatchObject({ job: "pending", message: "paused", attempts: 0 });
});
it("does not mark a disconnected account's message sent", async () => {
  vi.stubGlobal("fetch", async () => Response.json({
    code: "session_not_connected", outcome: "not_sent", error: "pair again",
  }, { status: 409 }));
  expect((await runTick(db, env, { now })).pausedByGateway).toBe(1);
  expect(await state()).toMatchObject({ job: "pending", message: "paused", attempts: 0 });
});
