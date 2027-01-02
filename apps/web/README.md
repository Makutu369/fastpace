# PaceSend web

TanStack Start renders the public site and hosts the workspace. The authenticated routes load the existing Fastpace API from the browser. They use the same Better Auth session and workspace selection as the original dashboard.

## Local development

Run `pnpm install --frozen-lockfile` at the repository root. Use `pnpm dev` for the existing local stack with Postgres and the mock WhatsApp gateway. When the API is already running, use `pnpm dev:dashboard` to start just this frontend on http://localhost:5173. The Vite proxy sends `/api` to http://127.0.0.1:8787 by default. Set `API_ORIGIN` to point at another development API.

Use `pnpm --filter @fastpace/web smoke` with the local frontend and API running to check page rendering and plan data. Use `pnpm typecheck` and `pnpm --filter @fastpace/web build` to verify a checkout. The original dashboard is still available with `pnpm dev:legacy` on the same port when the new frontend is stopped.

## Hosting

For real WhatsApp pairing, open [Numbers](https://pacesend-web.brightdreamfuture6.workers.dev/app/accounts) and sign in with your production account. Local preview logins and data stay local.

The `pacesend-web` Cloudflare Worker forwards `/api/` requests to the existing `fastpace-api` service binding. Only the API needs WhatsApp gateway credentials. Better Auth trusts the exact HTTPS origin via `PREVIOUS_APP_URLS` in the API configuration. The original dashboard remains the primary domain for email and billing callbacks.

Run `pnpm deploy:dashboard` to publish this frontend. Set `WEB_ORIGIN` to the deployed HTTPS origin and run `pnpm --filter @fastpace/web smoke` to verify page rendering, API routing and login callback configuration without creating a user or pairing a device.
