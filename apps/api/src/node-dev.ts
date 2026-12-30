/**
 * Local development server for the Fastpace API (plain Node + Hono, no
 * workerd required). Loads configuration from process.env / .env files.
 *
 *   pnpm dev:api
 */
import path from "node:path";
import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import app from "./index";
import type { Env } from "./env";
import { closeAllDbPools } from "./db";

// Load .env files if present (root, then app-specific overrides).
for (const candidate of ["../../.env", ".env"]) {
  const file = path.resolve(process.cwd(), candidate);
  if (existsSync(file)) {
    try {
      (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(file);
    } catch {
      // ignore malformed env files in dev
    }
  }
}

const port = parseInt(process.env.PORT ?? "8787", 10) || 8787;

const env: Env = {
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://recall:recall@127.0.0.1:5433/fastpace_app",
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "fastpace-local-development-secret-please-change-me",
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL ?? "http://localhost:5173",
  APP_URL: process.env.APP_URL ?? "http://localhost:5173",
  API_PUBLIC_URL: process.env.API_PUBLIC_URL ?? `http://127.0.0.1:${port}`,
  ENVIRONMENT: process.env.ENVIRONMENT ?? "development",
  REQUIRE_EMAIL_VERIFICATION: process.env.REQUIRE_EMAIL_VERIFICATION ?? "false",

  GATEWAY_URL: process.env.GATEWAY_URL ?? "http://127.0.0.1:8090",
  GATEWAY_API_KEY: process.env.GATEWAY_API_KEY ?? "dev-api-key",
  GATEWAY_PROVIDER: process.env.GATEWAY_PROVIDER,
  CF_ACCESS_CLIENT_ID: process.env.CF_ACCESS_CLIENT_ID,
  CF_ACCESS_CLIENT_SECRET: process.env.CF_ACCESS_CLIENT_SECRET,
  GATEWAY_WEBHOOK_SECRET: process.env.GATEWAY_WEBHOOK_SECRET ?? "dev-webhook-secret",

  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM,
  PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY,
  PAYSTACK_API_URL: process.env.PAYSTACK_API_URL,

  NEON_STORAGE_ENDPOINT: process.env.NEON_STORAGE_ENDPOINT,
  NEON_STORAGE_REGION: process.env.NEON_STORAGE_REGION,
  NEON_STORAGE_ID: process.env.NEON_STORAGE_ID,
  NEON_STORAGE_SECRET: process.env.NEON_STORAGE_SECRET,
};

const server = serve(
  {
    port,
    fetch: (request) =>
      app.fetch(request, env, {
        waitUntil(promise: Promise<unknown>) {
          promise.catch((err) => console.error("waitUntil task failed", err));
        },
        passThroughOnException() {},
      } as ExecutionContext),
  },
  (info) => {
    console.log(`[api] Fastpace API listening on http://127.0.0.1:${info.port}`);
    console.log(`[api] gateway: ${env.GATEWAY_URL} | db: ${env.DATABASE_URL?.replace(/:[^:@/]+@/, ":***@")}`);
  },
);

function shutdown() {
  server.close(() => {
    closeAllDbPools().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 1500);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
