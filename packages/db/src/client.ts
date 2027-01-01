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
 * Failures that happen before a statement reaches the database: DNS trouble,
 * refused/timeout on connect, or Neon's HTTP endpoint rejecting the fetch
 * (suspended compute waking up). These are safe to retry because no row was
 * touched yet. Mid-query drops (ECONNRESET, socket hang up) are deliberately
 * excluded — retrying those could double-apply a write.
 */
const TRANSIENT_DB_ERROR_PATTERNS = [
  "error connecting to database",
  "fetch failed",
  "connection timeout",
  "econnrefused",
  "enotfound",
  "etimedout",
];

export function isTransientDbError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 5; depth++) {
    const candidate = current as { message?: unknown; code?: unknown; cause?: unknown };
    const message = typeof candidate.message === "string" ? candidate.message.toLowerCase() : "";
    const code = typeof candidate.code === "string" ? candidate.code.toLowerCase() : "";
    if (TRANSIENT_DB_ERROR_PATTERNS.some((pattern) => message.includes(pattern) || code === pattern)) return true;
    current = candidate.cause;
  }
  return false;
}

/** Drizzle wraps driver failures in a `DrizzleQueryError` whose message echoes the SQL. */
export function isDbQueryError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "DrizzleQueryError") return true;
  return err.message.startsWith("Failed query:");
}

async function retryTransient<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await run();
    } catch (err) {
      lastError = err;
      if (!isTransientDbError(err) || attempt === attempts - 1) throw err;
      await new Promise((resolve) => setTimeout(resolve, 150 * 2 ** attempt));
    }
  }
  throw lastError;
}

/** Retries only connection-level failures, so a cold database wakes up instead of erroring a request. */
function withTransientRetry<P extends { query: (...args: any[]) => any }>(pool: P): P {
  const originalQuery = pool.query.bind(pool);
  pool.query = ((...args: any[]) => {
    // Callback-style callers manage their own error handling; leave them untouched.
    if (typeof args[args.length - 1] === "function") return originalQuery(...args);
    return retryTransient(() => originalQuery(...args));
  }) as P["query"];
  return pool;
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
    const pool = withTransientRetry(
      new NeonPool({
        connectionString,
        max: options.max ?? 5,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 10_000,
      }),
    );
    const db = drizzleNeon(pool, { schema });
    return { db: db as unknown as Database, pool };
  }

  const pool = withTransientRetry(
    new PgPool({
      connectionString,
      max: options.max ?? 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    }),
  );
  const db = drizzleNode(pool, { schema });
  return { db, pool };
}

export * from "./schema";
