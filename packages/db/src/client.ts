import { drizzle as drizzleNode } from "drizzle-orm/node-postgres";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool as PgPool } from "pg";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import * as schema from "./schema";

export type Database = PgDatabase<any, typeof schema>;

export interface DbPool {
  end(): Promise<void>;
}

/** True inside Cloudflare Workers (workerd exposes WebSocketPair globally). */
export function isWorkersRuntime(): boolean {
  return typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined";
}

/**
 * Creates a Drizzle client for the current runtime.
 *
 * - Cloudflare Workers: Neon serverless driver. Plain queries go over HTTP
 *   (`poolQueryViaFetch`); interactive transactions use a request-scoped
 *   WebSocket pool that the caller must close with `pool.end()`.
 * - Node.js (local dev, scripts, tests): node-postgres over TCP.
 */
export function createDb(connectionString: string, options: { max?: number } = {}): { db: Database; pool: DbPool } {
  if (isWorkersRuntime()) {
    neonConfig.poolQueryViaFetch = true;
    const pool = new NeonPool({
      connectionString,
      max: options.max ?? 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    const db = drizzleNeon(pool, { schema });
    return { db: db as unknown as Database, pool };
  }

  const pool = new PgPool({
    connectionString,
    max: options.max ?? 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  const db = drizzleNode(pool, { schema });
  return { db, pool };
}

export * from "./schema";
