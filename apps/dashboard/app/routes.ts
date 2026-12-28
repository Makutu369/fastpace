import type { RouteConfig } from "@react-router/dev/routes";
import { index, layout, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("pricing", "routes/pricing.tsx"),

  route("login", "routes/login.tsx"),
  route("signup", "routes/signup.tsx"),
  route("forgot-password", "routes/forgot-password.tsx"),
  route("reset-password", "routes/reset-password.tsx"),
  route("invite/:token", "routes/invite.tsx"),

  layout("routes/app-layout.tsx", [
    route("app", "routes/app-overview.tsx"),
    route("app/schedule", "routes/app-schedule.tsx"),
    route("app/queue", "routes/app-queue.tsx"),
    route("app/history", "routes/app-history.tsx"),
    route("app/contacts", "routes/app-contacts.tsx"),
    route("app/status", "routes/app-status.tsx"),
    route("app/accounts", "routes/app-accounts.tsx"),
    route("app/accounts/:id", "routes/app-account-detail.tsx"),
    route("app/billing", "routes/app-billing.tsx"),
    route("app/settings", "routes/app-settings.tsx"),
  ]),

  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
