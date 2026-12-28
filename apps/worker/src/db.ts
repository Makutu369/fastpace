import { createDb, isWorkersRuntime, type Database } from "@fastpace/db";
import type { WorkerEnv } from "./env";

interface Cached {
  db: Database;
  pool: { end: () => Promise<void> };
}

// Node.js only: reuse a pg pool across ticks in local dev.
const nodeCache = new Map<string, Cached>();

export function connectionStringFor(env: WorkerEnv): string {
  const cs = env.DATABASE_URL;
  if (!cs) throw new Error("Database is not configured (set DATABASE_URL)");
  return cs;
}

/** Cached DB handle for the local Node dev runner. */
export function getDb(env: WorkerEnv): Database {
  const cs = connectionStringFor(env);
  let entry = nodeCache.get(cs);
  if (!entry) {
    const { db, pool } = createDb(cs, { max: 5 });
    entry = { db, pool };
    nodeCache.set(cs, entry);
  }
  return entry.db;
}

export interface RequestDb {
  db: Database;
  close: () => Promise<void>;
}

/**
 * Opens a database client scoped to one Worker invocation.
 * In Workers a fresh Neon serverless pool is created and must be closed via
 * `close()` when the invocation finishes.
 */
export function openDb(env: WorkerEnv): RequestDb {
  if (!isWorkersRuntime()) {
    return { db: getDb(env), close: async () => {} };
  }
  const { db, pool } = createDb(connectionStringFor(env), { max: 5 });
  return {
    db,
    close: async () => {
      await pool.end().catch(() => {});
    },
  };
}
