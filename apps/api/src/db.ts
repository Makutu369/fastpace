import { createDb, isWorkersRuntime, type Database } from "@fastpace/db";
import type { Env } from "./env";

interface Cached {
  db: Database;
  pool: { end: () => Promise<void> };
}

// Node.js only: reuse a pg pool across requests in local dev.
const nodeCache = new Map<string, Cached>();

export function connectionStringFor(env: Env): string {
  const cs = env.DATABASE_URL;
  if (!cs) throw new Error("Database is not configured (set DATABASE_URL)");
  return cs;
}

export interface RequestDb {
  db: Database;
  close: () => Promise<void>;
}

/**
 * Opens a database client scoped to one request.
 * In Workers a fresh Neon serverless pool is created and must be closed via
 * `close()` after the request. In Node.js (local dev) the pool is cached.
 */
export function openDb(env: Env): RequestDb {
  const cs = connectionStringFor(env);

  if (!isWorkersRuntime()) {
    let entry = nodeCache.get(cs);
    if (!entry) {
      const { db, pool } = createDb(cs, { max: 5 });
      entry = { db, pool };
      nodeCache.set(cs, entry);
    }
    return { db: entry.db, close: async () => {} };
  }

  const { db, pool } = createDb(cs, { max: 5 });
  return {
    db,
    close: async () => {
      await pool.end().catch(() => {});
    },
  };
}

/** Test helper: closes and clears cached pools. */
export async function closeAllDbPools(): Promise<void> {
  for (const entry of nodeCache.values()) {
    await entry.pool.end().catch(() => {});
  }
  nodeCache.clear();
}
