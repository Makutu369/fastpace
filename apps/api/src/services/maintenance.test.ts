import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@fastpace/db/schema";
import { cleanUnusedMedia, monitorDeliveries, monitorWebhooks, recordGatewayOutage } from "./maintenance";

const pg = new PGlite();
const db = drizzle(pg, { schema });
beforeAll(async () => {
  const dir = new URL("../../../../packages/db/migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter(n => n.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(new URL(file, dir), "utf8"));
  }
  await pg.exec(`
    INSERT INTO "user" (id,name,email) VALUES ('u','user','user@example.test');
    INSERT INTO workspaces (name,owner_id) VALUES ('example','u');
    INSERT INTO whatsapp_accounts (workspace_id,label,gateway_tenant_id,status)
      SELECT id,'phone','test-session','connected' FROM workspaces;
    INSERT INTO scheduled_messages (account_id,workspace_id,to_phone,scheduled_for,body)
      SELECT a.id,a.workspace_id,CASE WHEN x='status' THEN NULL ELSE '1' END,
        now() - interval '10 minutes',x
      FROM whatsapp_accounts a CROSS JOIN unnest(array['overdue','status','retry','missing']) x;
    INSERT INTO message_jobs (scheduled_message_id,workspace_id,account_id,next_attempt_at)
      SELECT id,workspace_id,account_id,CASE WHEN body='retry' THEN now()+interval '1 hour' ELSE scheduled_for END
      FROM scheduled_messages WHERE body<>'missing';
  `);
}, 30000);
afterAll(async () => pg.close());

it("alerts once per incident, respects retry/backoff, and clears independently", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await monitorDeliveries(db);
    await monitorDeliveries(db);
    await monitorWebhooks(db, [{ tenant: "test-session", count: 4 }, { tenant: "other", count: 9 }]);
    expect(spy).toHaveBeenCalledTimes(3);
    const alerts = await db.select().from(schema.deliveryAlerts);
    expect(Object.fromEntries(alerts.map(a => [a.kind, a.count]))).toEqual({ message: 2, status: 1, webhook: 4 });
    await recordGatewayOutage(db);
    await pg.exec("UPDATE whatsapp_accounts SET status='paused'");
    await monitorDeliveries(db);
    expect(await db.select().from(schema.deliveryAlerts)).toHaveLength(2);
    await monitorWebhooks(db, []);
    expect(await db.select().from(schema.deliveryAlerts)).toHaveLength(0);
  } finally {
    spy.mockRestore();
  }
});

it("preserves young uploads and every reference, and retries failed object deletes", async () => {
  await pg.exec(`
    INSERT INTO media_assets (workspace_id,key,filename,mime_type,kind,size,created_at)
      SELECT w.id, 'ws/' || w.id || '/' || gen_random_uuid() || '.png',x,'image/png','image',123,
        CASE WHEN x='young' THEN now() ELSE now()-interval '8 days' END
      FROM workspaces w CROSS JOIN unnest(array['unused','young','status','scheduled','history']) x;
    UPDATE scheduled_messages SET media_asset_id=(SELECT id FROM media_assets WHERE filename='scheduled') WHERE body='overdue';
    UPDATE scheduled_messages SET media_key=(SELECT key FROM media_assets WHERE filename='status') WHERE body='status';
    INSERT INTO messages(workspace_id,media_key,to_phone)
      SELECT workspace_id,key,'1' FROM media_assets WHERE filename='history';
  `);
  const key = (await pg.query<{key:string}>("SELECT key FROM media_assets WHERE filename='unused'")).rows[0].key;
  const storage = { delete: vi.fn().mockRejectedValueOnce(new Error("storage offline")).mockResolvedValue(undefined) };
  await expect(cleanUnusedMedia(db, storage)).rejects.toThrow("retained");
  expect(storage.delete).toHaveBeenCalledWith(key);
  expect(await db.select().from(schema.mediaAssets)).toHaveLength(4);
  expect(await cleanUnusedMedia(db, storage)).toBe(0);
  await pg.exec("UPDATE media_deletions SET next_attempt_at=now()");
  expect(await cleanUnusedMedia(db, storage)).toBe(1);
  expect(await db.select().from(schema.mediaDeletions)).toHaveLength(0);
  expect(storage.delete).toHaveBeenCalledTimes(2);
});
