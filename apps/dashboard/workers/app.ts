import { createRequestHandler } from "react-router";

/**
 * Cloudflare Worker entry for the Fastpace dashboard.
 *
 * - Static assets in `build/client` (JS, CSS, fonts, favicon) are served by
 *   Workers Assets. Every other path reaches this worker, which renders the
 *   React Router app on the server (see `wrangler.jsonc`).
 * - `/api/*` is forwarded to the API Worker through the `API` service binding
 *   (same-zone, no public hop) or to `API_ORIGIN` for previews.
 * - SSR loaders talk to the API via the same binding, using the per-request
 *   runtime token consumed by `app/lib/server-api.ts`.
 */
interface ProxyEnv {
  API?: { fetch(request: Request): Promise<Response> };
  API_ORIGIN?: string;
}

interface CfProperties {
  country?: string;
  timezone?: string;
}

const RUNTIME_HEADER = "x-fastpace-api-runtime";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  "production",
);

function forwardedHeaders(request: Request): Headers {
  const headers = new Headers(request.headers);
  const url = new URL(request.url);
  if (!headers.has("x-forwarded-host")) headers.set("x-forwarded-host", url.host);
  if (!headers.has("x-forwarded-proto")) headers.set("x-forwarded-proto", url.protocol.replace(":", ""));

  // These are derived from Cloudflare's request metadata, never trusted from the client.
  headers.delete("cf-ipcountry");
  headers.delete("x-fastpace-ip-timezone");
  headers.delete(RUNTIME_HEADER);

  // Preserve Cloudflare's IP geolocation across the service-binding hop.
  const cf = (request as Request & { cf?: CfProperties }).cf;
  if (cf?.country && /^[A-Z]{2}$/.test(cf.country)) headers.set("cf-ipcountry", cf.country);
  if (cf?.timezone) headers.set("x-fastpace-ip-timezone", cf.timezone);

  return headers;
}

function withForwardedHeaders(request: Request): Request {
  return new Request(request, { headers: forwardedHeaders(request) });
}

async function proxyApi(request: Request, url: URL, env: ProxyEnv): Promise<Response> {
  const forwarded = withForwardedHeaders(request);
  try {
    if (env.API) {
      return await env.API.fetch(forwarded);
    }
    if (env.API_ORIGIN) {
      const target = new URL(url.pathname + url.search, env.API_ORIGIN);
      return await fetch(new Request(target.toString(), forwarded));
    }
  } catch (err) {
    console.error("API proxy error", err);
    return Response.json(
      { error: "The API is unreachable right now. Please try again shortly.", code: "api_unreachable" },
      { status: 502 },
    );
  }
  return Response.json(
    { error: "API is not configured for this deployment.", code: "api_not_configured" },
    { status: 502 },
  );
}

async function renderApp(request: Request, env: ProxyEnv): Promise<Response> {
  const token = crypto.randomUUID();
  const store = (globalThis.__fastpaceApiRuntimes ??= new Map());
  store.set(token, { API: env.API, API_ORIGIN: env.API_ORIGIN });

  const headers = forwardedHeaders(request);
  headers.set(RUNTIME_HEADER, token);

  try {
    return await requestHandler(new Request(request, { headers }));
  } catch (err) {
    console.error("SSR error", err);
    return new Response("The dashboard is temporarily unavailable. Please try again shortly.", {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  } finally {
    store.delete(token);
  }
}

export default {
  async fetch(request: Request, env: ProxyEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return proxyApi(request, url, env);
    }
    return renderApp(request, env);
  },
};
