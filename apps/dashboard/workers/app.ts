/**
 * Cloudflare Worker entry for the Fastpace dashboard.
 *
 * Static assets (the built React Router SPA) are served directly by Workers
 * Assets. Only `/api/*` requests reach this handler (see `run_worker_first`
 * in wrangler.jsonc), which forwards them to the API Worker through the `API`
 * service binding (same-zone, no public hop) or to `API_ORIGIN` for previews.
 */
interface ProxyEnv {
  API?: { fetch(request: Request): Promise<Response> };
  API_ORIGIN?: string;
}

interface CfProperties {
  country?: string;
  timezone?: string;
}

function withForwardedHeaders(request: Request): Request {
  const headers = new Headers(request.headers);
  const url = new URL(request.url);
  if (!headers.has("x-forwarded-host")) headers.set("x-forwarded-host", url.host);
  if (!headers.has("x-forwarded-proto")) headers.set("x-forwarded-proto", url.protocol.replace(":", ""));

  // Preserve Cloudflare's IP geolocation across the service-binding hop.
  const cf = (request as Request & { cf?: CfProperties }).cf;
  if (cf?.country && /^[A-Z]{2}$/.test(cf.country)) headers.set("cf-ipcountry", cf.country);
  if (cf?.timezone) headers.set("x-fastpace-ip-timezone", cf.timezone);

  return new Request(request, { headers });
}

export default {
  async fetch(request: Request, env: ProxyEnv): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return new Response("Not found", { status: 404 });
    }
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
      return Response.json({ error: "The API is unreachable right now. Please try again shortly.", code: "api_unreachable" }, { status: 502 });
    }
    return Response.json({ error: "API is not configured for this deployment.", code: "api_not_configured" }, { status: 502 });
  },
};
