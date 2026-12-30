import { Hono } from "hono";
import { withDb, type AppEnv } from "./context";
import { getAuth } from "./auth";
import { ApiError, errorResponse } from "./errors";
import overviewRoutes from "./routes/overview";
import accountsRoutes from "./routes/accounts";
import contactsRoutes from "./routes/contacts";
import mediaRoutes from "./routes/media";
import scheduledRoutes from "./routes/scheduled";
import statusesRoutes from "./routes/statuses";
import messagesRoutes from "./routes/messages";
import billingRoutes from "./routes/billing";
import workspaceRoutes from "./routes/workspace";
import inviteRoutes from "./routes/invites";
import gatewayWebhookRoutes from "./routes/gateway-webhook";
import paystackRoutes from "./routes/paystack";
import { maintenance } from "./services/maintenance";
import type { Env } from "./env";

const app = new Hono<AppEnv>();

app.use("*", withDb);

// Health check (also confirms DB connectivity).
app.get("/health", async (c) => {
  try {
    await c.var.db.execute("select 1");
    return c.json({ ok: true, service: "fastpace-api", time: new Date().toISOString() });
  } catch (err) {
    console.error("Health check failed", err);
    return c.json({ ok: false, service: "fastpace-api", error: "db_error" }, 503);
  }
});

app.onError((err, c) => {
  if (!(err instanceof ApiError)) console.error("API error", c.req.method, c.req.path, err);
  return errorResponse(err);
});

app.notFound((c) => c.json({ error: "Not found", code: "not_found" }, 404));

// Better Auth handles /api/auth/* (sign-up, sign-in, session, password reset, ...).
app.on(["GET", "POST"], "/api/auth/*", (c) => {
  const auth = getAuth(c.env, c.get("db"));
  return auth.handler(c.req.raw);
});

// Internal webhooks (not exposed through the dashboard proxy).
app.route("/internal/gateway", gatewayWebhookRoutes);
app.route("/internal/paystack", paystackRoutes);

// Application API.
app.route("/api/v1", overviewRoutes);
app.route("/api/v1/accounts", accountsRoutes);
app.route("/api/v1/contacts", contactsRoutes);
app.route("/api/v1/media", mediaRoutes);
app.route("/api/v1/scheduled", scheduledRoutes);
app.route("/api/v1/statuses", statusesRoutes);
app.route("/api/v1/messages", messagesRoutes);
app.route("/api/v1", billingRoutes);
app.route("/api/v1/invites", inviteRoutes);
app.route("/api/v1/workspace", workspaceRoutes);

export { app };
export default {
  fetch: app.fetch,
  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(maintenance(env, controller.scheduledTime));
  },
};
