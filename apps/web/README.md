# PaceSend web

TanStack Start renders the public site and hosts the workspace. The authenticated routes load the existing Fastpace API from the browser. They use the same Better Auth session and workspace selection as the original dashboard.

## Local development

Run `pnpm install --frozen-lockfile` at the repository root. Use `pnpm dev` for the existing local stack with Postgres and the mock WhatsApp gateway. When the API is already running, use `pnpm dev:dashboard` to start just this frontend on http://localhost:5173. The Vite proxy sends `/api` to http://127.0.0.1:8787 by default. Set `API_ORIGIN` to point at another development API.

Use `pnpm --filter @fastpace/web smoke` with the local frontend and API running to check page rendering and plan data. Use `pnpm typecheck` and `pnpm --filter @fastpace/web build` to verify a checkout. The original dashboard is still available with `pnpm dev:legacy` on the same port when the new frontend is stopped.

## Hosting

The production build targets the separate `pacesend-web` Cloudflare Worker. It forwards requests under `/api/` to the existing `fastpace-api` service binding. The API's trusted origins, app URL, and email and payment callbacks must match the public domain before cutover. A new workers.dev address does not automatically become an accepted login origin.
