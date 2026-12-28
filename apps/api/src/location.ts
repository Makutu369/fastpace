import {
  countryForTimeZone,
  isValidTimeZone,
  timeZoneForCountry,
} from "@fastpace/shared";

export interface RequestLocation {
  country: string | null;
  timezone: string | null;
}

interface CfProperties {
  country?: string;
  timezone?: string;
}

const UNKNOWN_COUNTRIES = new Set(["XX", "T1", "A1", "A2", "O1"]);

function normalizeCountry(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || UNKNOWN_COUNTRIES.has(code)) return null;
  return code;
}

function normalizeTimezone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const tz = raw.trim();
  return tz && isValidTimeZone(tz) ? tz : null;
}

function isPublicIp(ip: string): boolean {
  const value = ip.trim();
  if (!value) return false;
  if (value === "::1" || value === "127.0.0.1" || value.startsWith("127.")) return false;
  if (value.startsWith("10.") || value.startsWith("192.168.") || value.startsWith("169.254.")) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(value)) return false;
  if (value.startsWith("100.")) {
    const second = Number(value.split(".")[1]);
    if (second >= 64 && second <= 127) return false;
  }
  if (value.toLowerCase().startsWith("fe80:") || value.toLowerCase().startsWith("fc") || value.toLowerCase().startsWith("fd")) {
    return false;
  }
  return /^[\da-fA-F:.]+$/.test(value);
}

function clientIp(headers: Headers | null): string | null {
  if (!headers) return null;
  const raw =
    headers.get("cf-connecting-ip") ??
    headers.get("true-client-ip") ??
    headers.get("x-real-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0] ??
    null;
  if (!raw) return null;
  const ip = raw.trim();
  return isPublicIp(ip) ? ip : null;
}

function finalizeLocation(country: string | null, timezone: string | null): RequestLocation {
  const tz =
    timezone ??
    (country ? normalizeTimezone(timeZoneForCountry(country)) : null) ??
    null;
  const resolvedCountry =
    country ?? (tz ? normalizeCountry(countryForTimeZone(tz)) : null);
  return { country: resolvedCountry, timezone: tz };
}

/** Location info available synchronously from Cloudflare or the browser header. */
export function detectRequestLocation(
  request?: Request | null,
  headers?: Headers | null,
): RequestLocation {
  const h = headers ?? request?.headers ?? null;
  const cf = (request as (Request & { cf?: CfProperties }) | null | undefined)?.cf;

  const country =
    normalizeCountry(h?.get("cf-ipcountry")) ??
    normalizeCountry(h?.get("x-vercel-ip-country")) ??
    normalizeCountry(cf?.country);

  const ipTimezone =
    normalizeTimezone(cf?.timezone) ??
    normalizeTimezone(h?.get("x-fastpace-ip-timezone"));

  if (country || ipTimezone) return finalizeLocation(country, ipTimezone);
  return finalizeLocation(null, normalizeTimezone(h?.get("x-client-timezone")));
}

interface IpGeoResult {
  country: string | null;
  timezone: string | null;
}

const geoCache = new Map<string, { at: number; value: IpGeoResult }>();
const GEO_TTL_MS = 60 * 60 * 1000;

async function lookupIp(ip: string): Promise<IpGeoResult> {
  const key = ip || "__egress__";
  const cached = geoCache.get(key);
  if (cached && Date.now() - cached.at < GEO_TTL_MS) return cached.value;

  try {
    const url = ip ? `https://ipwho.is/${encodeURIComponent(ip)}` : "https://ipwho.is/";
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return { country: null, timezone: null };
    const body = (await res.json()) as {
      success?: boolean;
      country_code?: string;
      timezone?: { id?: string } | string;
    };
    if (body.success === false) return { country: null, timezone: null };
    const tzRaw = typeof body.timezone === "string" ? body.timezone : body.timezone?.id;
    const value = {
      country: normalizeCountry(body.country_code),
      timezone: normalizeTimezone(tzRaw),
    };
    if (geoCache.size > 500) geoCache.clear();
    geoCache.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return { country: null, timezone: null };
  }
}

/**
 * Resolves the visitor's location from Cloudflare IP geolocation, otherwise
 * from an IP geo lookup, and only then from the browser-provided timezone.
 * In development, when the request IP is loopback, the machine's public egress
 * IP is used so local testing still resolves the real country/timezone.
 */
export async function resolveRequestLocation(
  request?: Request | null,
  headers?: Headers | null,
  options: { allowEgressLookup?: boolean } = {},
): Promise<RequestLocation> {
  const h = headers ?? request?.headers ?? null;
  const cf = (request as (Request & { cf?: CfProperties }) | null | undefined)?.cf;

  const edgeCountry =
    normalizeCountry(h?.get("cf-ipcountry")) ??
    normalizeCountry(h?.get("x-vercel-ip-country")) ??
    normalizeCountry(cf?.country);
  const edgeTimezone =
    normalizeTimezone(cf?.timezone) ??
    normalizeTimezone(h?.get("x-fastpace-ip-timezone"));

  if (edgeCountry || edgeTimezone) return finalizeLocation(edgeCountry, edgeTimezone);

  const ip = clientIp(h);
  if (ip || options.allowEgressLookup) {
    const geo = await lookupIp(ip ?? "");
    if (geo.country || geo.timezone) {
      return finalizeLocation(geo.country, geo.timezone);
    }
  }

  return finalizeLocation(null, normalizeTimezone(h?.get("x-client-timezone")));
}
