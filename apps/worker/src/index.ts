import { openDb } from "./db";
import type { WorkerEnv } from "./env";
import { runTick, type TickSummary } from "./processor";

async function handleTick(env: WorkerEnv, source: string): Promise<TickSummary> {
  const { db, close } = openDb(env);
  try {
    const summary = await runTick(db, env, { enqueueFollowUp: source !== "manual" });
    if (source === "cron" || summary.sent || summary.failed || summary.unknown || summary.retried) {
      console.log(JSON.stringify({ level: "info", msg: "tick", source, ...summary }));
    }
    return summary;
  } catch (err) {
    console.error("Worker tick failed", source, err);
    return {
      now: new Date().toISOString(),
      workerId: env.WORKER_ID ?? "worker",
      staleRecovered: 0,
      staleUnknown: 0,
      subscriptionsExpired: 0,
      pausedDisconnected: 0,
      canceledOrphans: 0,
      claimed: 0,
      sent: 0,
      retried: 0,
      failed: 0,
      unknown: 0,
      pausedByGateway: 0,
      skipped: 0,
      followUpDelaySeconds: null,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await close();
  }
}

export default {
  async scheduled(_controller: ScheduledController, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleTick(env, "cron"));
  },

  async queue(_batch: MessageBatch<unknown>, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleTick(env, "queue"));
  },

  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return Response.json({ ok: true, service: "fastpace-worker", time: new Date().toISOString() });
    }
    if (url.pathname === "/tick" && request.method === "POST") {
      const secret = env.TICK_SECRET;
      const provided = request.headers.get("x-tick-secret") ?? "";
      if (secret) {
        if (provided !== secret) return Response.json({ error: "Forbidden" }, { status: 403 });
      } else if (env.ENVIRONMENT === "production") {
        return Response.json({ error: "TICK_SECRET is not configured" }, { status: 403 });
      }
      const summary = await handleTick(env, "manual");
      return Response.json(summary, { status: summary.error ? 500 : 200 });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  },
};
