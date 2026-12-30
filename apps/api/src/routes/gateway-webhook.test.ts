import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@fastpace/db/schema";
import { createApp } from "../context";
import { hmacHex } from "../crypto";
import { applyGatewayStatus } from "../services/gateway-status";
import webhook from "./gateway-webhook";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const app = createApp();
app.use("*", async (c, next) => {
  c.set("db", db);
  await next();
});
app.route("/", webhook);
const env = { BETTER_AUTH_SECRET: "test", BETTER_AUTH_URL: "https://test.example", GATEWAY_WEBHOOK_SECRET: "test" };
async function post(payload: object, secret = "test") {
  const body = JSON.stringify({ tenant_id: "session", ...payload });
  return app.request("/events", {
    method: "POST", body, headers: { "x-wa-signature": "sha256=" + await hmacHex(secret, body) },
  }, env);
}

beforeAll(async () => {
  const dir = new URL("../../../../packages/db/migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(new URL(file, dir), "utf8"));
  }
  await pg.exec(`
    INSERT INTO "user" (id,name,email) VALUES ('test','test','test@example.com');
    INSERT INTO workspaces (name,owner_id) VALUES ('test','test');
    INSERT INTO whatsapp_accounts (workspace_id,label,gateway_tenant_id,status,last_error)
      SELECT id,'phone','session','paused','Sending paused by you' FROM workspaces;
    INSERT INTO messages (account_id,workspace_id,to_phone,wa_message_id)
      SELECT id,workspace_id,'+12345678901','outbound' FROM whatsapp_accounts;
  `);
}, 30000);
afterAll(async () => pg.close());

it("rejects unsigned or incorrectly signed webhooks", async () => {
  expect((await post({ event: "session.status", status: "connected" }, "other")).status).toBe(401);
});
it("does not undo manual pauses on reconnect", async () => {
  expect((await post({ event: "session.status", status: "connected" })).status).toBe(200);
  expect((await db.select().from(schema.whatsappAccounts))[0].status).toBe("paused");
});
it("honors explicit disconnect even while manually paused", async () => {
  const [account] = await db.select().from(schema.whatsappAccounts);
  const result = await applyGatewayStatus(db, account.id, "disconnected", { source: "manual_disconnect", lastError: "Disconnected by you" });
  expect(result?.account.status).toBe("disconnected");
});
it("keeps the highest receipt and ignores invalid timestamps", async () => {
  for (const receipt_type of ["read", "delivered"]) {
    expect((await post({ event: "message.receipt", receipt_type, receipt_ts: "invalid", message_ids: ["outbound"] })).status).toBe(200);
  }
  expect((await db.select().from(schema.messages))[0].status).toBe("read");
});
it("rolls back an interrupted inbound event, then records a retried opt-out once", async () => {
  const event = { event: "message.received", event_id: "stop", message_id: "inbound", text: "STOP", sender_jid: "12345678901@s.whatsapp.net" };
  await pg.exec("ALTER TABLE contacts ADD CONSTRAINT simulated_failure CHECK (NOT opted_out)");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await post(event)).status).toBe(500);
  } finally {
    log.mockRestore();
    await pg.exec("ALTER TABLE contacts DROP CONSTRAINT simulated_failure");
  }
  expect(await db.select().from(schema.gatewayEvents)).toHaveLength(0);
  expect((await post(event)).status).toBe(200);
  expect(await (await post(event)).json()).toMatchObject({ duplicate: true });
  expect(await db.select().from(schema.gatewayEvents)).toHaveLength(1);
  expect((await db.select().from(schema.contacts))[0].optedOut).toBe(true);
});

it("ignores a late disconnect after a newer connection", async () => {
  const later = new Date(Date.now() + 1000).toISOString();
  await post({ event: "session.status", event_id: "new", status: "connected", occurred_at: later });
  await post({ event: "session.status", event_id: "old", status: "disconnected", occurred_at: "2025-01-01T00:00:00Z" });
  expect((await db.select().from(schema.whatsappAccounts))[0].status).toBe("connected");
});

it("retries an early receipt until the outbound message exists", async () => {
  const receipt = { event_id: "early", event: "message.receipt", message_ids: ["early-id"],
    receipt_type: "read", enqueued_at: new Date().toISOString() };
  expect((await post(receipt)).status).toBe(503);
  await pg.exec(`INSERT INTO messages (account_id,workspace_id,to_phone,wa_message_id)
    SELECT id,workspace_id,'+12345678901','early-id' FROM whatsapp_accounts`);
  expect((await post(receipt)).status).toBe(200);
  expect((await pg.query("SELECT status FROM messages WHERE wa_message_id='early-id'")).rows[0]).toEqual({ status: "read" });
});
