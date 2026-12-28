import { createDb, type Database } from "@fastpace/db";
import type { WorkerEnv } from "./env";

interface Cached {
  db: Database;
  pool: { end: () => Promise<void> };
}

const cache = new Map<string, Cached>();

export function getDb(env: WorkerEnv): Database {
  const cs = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
  if (!cs) throw new Error("Database is not configured (bind HYPERDRIVE or set DATABASE_URL)");
  let entry = cache.get(cs);
  if (!entry) {
    const { db, pool } = createDb(cs, { max: 5 });
    entry = { db, pool };
    cache.set(cs, entry);
  }
  return entry.db;
}
