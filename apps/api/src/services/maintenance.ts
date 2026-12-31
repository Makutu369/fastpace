import { sql, type SQL } from "drizzle-orm";
import type { Database } from "@fastpace/db";
import { createGatewayClient, neonMedia } from "@fastpace/shared";
import type { Env } from "../env";
import { openDb } from "../db";
import { expireDueSubscriptions } from "./billing";

async function rows<T>(db: Pick<Database, "execute">, query: SQL): Promise<T[]> {
  const result = await db.execute(query) as { rows?: T[] } | T[];
  return Array.isArray(result) ? result : result.rows ?? [];
}

// Keep one incident per workspace and cause. A successful scan also clears
// resolved incidents. A failed scan leaves the last known alerts intact.
async function reconcile(db: Database, scope: SQL, findings: SQL) {
  const changes = await rows<{ kind: string; count: number; workspace_id: string }>(db, sql`
    WITH findings AS (${findings}), active AS (
      INSERT INTO delivery_alerts (workspace_id, kind, count)
      SELECT workspace_id, kind, count FROM findings
      ON CONFLICT (workspace_id, kind) DO UPDATE
        SET count=EXCLUDED.count, checked_at=now()
      RETURNING workspace_id, kind, count, started_at, checked_at
    ), resolved AS (
      DELETE FROM delivery_alerts d WHERE ${scope}
        AND NOT EXISTS (SELECT 1 FROM findings f WHERE f.workspace_id=d.workspace_id AND f.kind=d.kind)
      RETURNING workspace_id, kind
    )
    SELECT workspace_id,kind,count FROM active WHERE started_at=checked_at
    UNION ALL SELECT workspace_id,kind,0 FROM resolved
  `);
  for (const change of changes) {
    const line = JSON.stringify({ event: change.count ? "delivery.stalled" : "delivery.recovered", ...change });
    if (change.count) console.error(line);
    else console.info(line);
  }
}

export function monitorDeliveries(db: Database) {
  return reconcile(db, sql`d.kind IN ('message','status')`, sql`
    SELECT s.workspace_id, CASE WHEN s.to_phone IS NULL THEN 'status' ELSE 'message' END AS kind,
      count(*)::int AS count
    FROM scheduled_messages s
    JOIN whatsapp_accounts a ON a.id=s.account_id
    LEFT JOIN message_jobs j ON j.scheduled_message_id=s.id
    WHERE s.status IN ('scheduled','processing','paused')
      AND a.archived_at IS NULL AND a.status <> 'paused'
      AND s.scheduled_for < now()-interval '5 minutes'
      AND CASE WHEN s.status='paused' THEN true
        WHEN j.status='processing'
        THEN coalesce(j.locked_at,j.updated_at) < now()-interval '3 minutes'
        ELSE greatest(s.scheduled_for,j.next_attempt_at,
          a.last_sent_at + a.pacing_seconds * interval '1 second') < now()-interval '5 minutes'
      END
    GROUP BY 1,2
  `);
}

export function monitorWebhooks(db: Database, stalled: Array<{ tenant: string; count: number }>) {
  return reconcile(db, sql`d.kind IN ('webhook','gateway')`, sql`
    SELECT a.workspace_id, 'webhook' AS kind, sum(w.count)::int AS count
    FROM jsonb_to_recordset(${JSON.stringify(stalled)}::jsonb) w(tenant text, count int)
    JOIN whatsapp_accounts a ON a.gateway_tenant_id=w.tenant
    WHERE a.archived_at IS NULL AND w.count>0 GROUP BY 1
  `);
}

export function recordGatewayOutage(db: Database) {
  // Keep previous webhook warnings until the dispatcher responds again.
  return reconcile(db, sql`d.kind='gateway'`, sql`
    SELECT workspace_id, 'gateway' AS kind, count(*)::int AS count
    FROM whatsapp_accounts WHERE archived_at IS NULL AND status='connected'
    GROUP BY workspace_id
  `);
}

const unused = sql`NOT EXISTS (
    SELECT 1 FROM scheduled_messages s WHERE s.media_asset_id=a.id OR s.media_key=a.key
  ) AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.media_key=a.key)`;

// Lock the metadata first, then recheck references in a fresh READ COMMITTED
// snapshot. Scheduling takes a conflicting key-share lock before attaching.
// No storage I/O is performed until the retirement transaction has committed.
export async function cleanUnusedMedia(db: Database, storage: { delete(key: string): Promise<void> }) {
  await db.transaction(async (tx) => {
    const assets = await rows<{ id: string }>(tx, sql`
      SELECT a.id FROM media_assets a
      WHERE a.created_at < now()-interval '7 days'
        AND a.key LIKE 'ws/' || a.workspace_id::text || '/%'
        AND a.key ~ '^ws/[a-f0-9-]+/(status-)?[a-f0-9-]{36}([.][a-zA-Z0-9]{1,10})?$'
        AND ${unused}
      ORDER BY a.created_at LIMIT 20 FOR UPDATE SKIP LOCKED
    `);
    if (!assets.length) return;
    await tx.execute(sql`
      WITH retired AS (
        DELETE FROM media_assets a
        WHERE a.id IN (${sql.join(assets.map(({ id }) => sql`${id}::uuid`), sql`,`)})
          AND ${unused} RETURNING a.key
      )
      INSERT INTO media_deletions (key) SELECT key FROM retired ON CONFLICT DO NOTHING
    `);
  });
  const batch = await rows<{ key: string }>(db, sql`
    WITH due AS (
      SELECT key FROM media_deletions WHERE next_attempt_at<=now()
      ORDER BY next_attempt_at LIMIT 20 FOR UPDATE SKIP LOCKED
    )
    UPDATE media_deletions m SET next_attempt_at=now()+interval '1 hour'
    FROM due WHERE m.key=due.key RETURNING m.key
  `);
  let failed = 0;
  for (let i = 0; i < batch.length; i += 4) {
    await Promise.all(batch.slice(i, i+4).map(async ({ key }) => {
      try {
        await storage.delete(key);
        await db.execute(sql`DELETE FROM media_deletions WHERE key=${key}`);
      } catch {
        failed++;
      }
    }));
  }
  if (failed) throw new Error(`${failed} media deletions retained for retry`);
  return batch.length;
}

export async function maintenance(env: Env, time: number) {
  const { db, close } = openDb(env);
  try {
    const tasks: Array<[string, () => Promise<unknown>]> = [
      ["billing", () => expireDueSubscriptions(db, new Date(time))],
      ["deliveries", () => monitorDeliveries(db)],
      ["webhooks", async () => {
        let stalled;
        try {
          const gateway = createGatewayClient(env);
          if (gateway.provider !== "neon-baileys") return;
          stalled = await gateway.drainWebhooks();
        } catch (error) {
          await recordGatewayOutage(db);
          throw error;
        }
        await monitorWebhooks(db, stalled);
      }],
    ];
    if (new Date(time).getUTCMinutes() === 0) {
      tasks.push(["media", () => cleanUnusedMedia(db, neonMedia(env))]);
    }
    const results = await Promise.allSettled(tasks.map(async ([, run]) => run()));
    const failures = tasks.filter((_, i) => results[i].status === "rejected").map(([name]) => name);
    if (failures.length) throw new Error("Maintenance failed for " + failures.join(", "));
  } finally {
    await close();
  }
}
