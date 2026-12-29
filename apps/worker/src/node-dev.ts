/**
 * Local development runner for the scheduling worker (runs in plain Node, no
 * workerd required). Polls the database on a short interval and runs the same
 * tick logic the Cloudflare Worker cron/queue handlers use.
 *
 *   pnpm dev:worker
 */
import { LocalR2Bucket } from "@fastpace/shared/node/local-r2";
import { getDb } from "./db";
import type { WorkerEnv } from "./env";
import { runTick } from "./processor";

const env: WorkerEnv = {
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://recall:recall@127.0.0.1:5433/fastpace_app",
  ENVIRONMENT: process.env.ENVIRONMENT ?? "development",
  WORKER_ID: process.env.WORKER_ID ?? `local-${process.pid}`,
  GATEWAY_URL: process.env.GATEWAY_URL ?? "http://127.0.0.1:8090",
  GATEWAY_API_KEY: process.env.GATEWAY_API_KEY,
  GATEWAY_PROVIDER: process.env.GATEWAY_PROVIDER,
  CF_ACCESS_CLIENT_ID: process.env.CF_ACCESS_CLIENT_ID,
  CF_ACCESS_CLIENT_SECRET: process.env.CF_ACCESS_CLIENT_SECRET,
  MEDIA_BUCKET: new LocalR2Bucket(process.env.MEDIA_DIR ?? ".local/media"),
};

const intervalMs = Math.max(500, parseInt(process.env.TICK_INTERVAL_MS ?? "2000", 10) || 2000);
let running = false;
let stopping = false;

async function loop() {
  while (!stopping) {
    if (!running) {
      running = true;
      try {
        const summary = await runTick(getDb(env), env, { enqueueFollowUp: false });
        if (summary.error) {
          console.error(`[worker] tick error: ${summary.error}`);
        } else if (summary.sent || summary.failed || summary.unknown || summary.retried || summary.pausedByGateway || summary.pausedDisconnected) {
          console.log(
            `[worker] tick ${summary.now} claimed=${summary.claimed} sent=${summary.sent} retried=${summary.retried} failed=${summary.failed} unknown=${summary.unknown} paused=${summary.pausedByGateway + summary.pausedDisconnected} next=${summary.followUpDelaySeconds ?? "-"}`,
          );
        }
      } catch (err) {
        console.error("[worker] tick crashed", err);
      } finally {
        running = false;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

console.log(`[worker] local runner started (interval ${intervalMs}ms, gateway ${env.GATEWAY_URL})`);
process.on("SIGINT", () => {
  stopping = true;
  setTimeout(() => process.exit(0), intervalMs + 100);
});
process.on("SIGTERM", () => {
  stopping = true;
  setTimeout(() => process.exit(0), intervalMs + 100);
});
void loop();
