import { createDb, type Database } from "@fastpace/db";
import type { Env } from "./env";

interface Cached {
  db: Database;
  pool: { end: () => Promise<void> };
  connectionString: string;
}

const cache = new Map<string, Cached>();

export function connectionStringFor(env: Env): string {
  const cs = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
  if (!cs) throw new Error("Database is not configured (bind HYPERDRIVE or set DATABASE_URL)");
  return cs;
}

/** Returns a Drizzle client cached per isolate for the active connection string. */
export function getDb(env: Env): Database {
  const cs = connectionStringFor(env);
  let entry = cache.get(cs);
  if (!entry) {
    const { db, pool } = createDb(cs, { max: 5 });
    entry = { db, pool, connectionString: cs };
    cache.set(cs, entry);
  }
  return entry.db;
}

/** Test helper: closes and clears cached pools. */
export async function closeAllDbPools(): Promise<void> {
  for (const entry of cache.values()) {
    await entry.pool.end().catch(() => {});
  }
  cache.clear();
}
