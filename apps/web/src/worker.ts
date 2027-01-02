import start from "@tanstack/react-start/server-entry";
export default {
  fetch(request: Request, env: { API: { fetch: (r: Request) => Promise<Response> } }) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return start.fetch(request);
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", url.protocol.slice(0, -1));
    headers.delete("x-fastpace-ip-timezone");
    headers.delete("cf-ipcountry");
    const cf = (request as Request & { cf?: { country?: string; timezone?: string } }).cf;
    if (cf?.country) headers.set("cf-ipcountry", cf.country);
    if (cf?.timezone) headers.set("x-fastpace-ip-timezone", cf.timezone);
    return env.API.fetch(new Request(request, { headers }));
  },
};
