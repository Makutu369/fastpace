import {
  formatDateTime,
  formatDayLabel,
  isValidTimeZone,
  normalizePhone,
  dialCodeForCountry,
  PhoneError,
} from "@fastpace/shared";

const CURRENCY_LOCALES: Record<string, string> = {
  GHS: "en-GH",
  USD: "en-US",
};

export function money(amountMinor: number, currency = "USD"): string {
  const value = amountMinor / 100;
  const code = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALES[code] ?? "en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: value % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `$${value.toLocaleString("en-US")}`;
  }
}

export function formatScheduleTime(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const day = formatDayLabel(iso, tz);
  const time = formatDateTime(iso, tz, { hour: "numeric", minute: "2-digit" }).replace(/^[A-Za-z]{3} \d{1,2}, /, "");
  return `${day}, ${time}`;
}

export function scheduleDayLabel(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "—";
  return formatDayLabel(date, tz);
}

export function scheduleClock(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(date);
}

export function formatFullDateTime(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  return formatDateTime(iso, timeZone, { year: "numeric", weekday: "short" });
}

export function formatTimeAgo(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const date = typeof iso === "string" ? new Date(iso) : iso;
  const diff = Date.now() - date.getTime();
  const abs = Math.abs(diff);
  const suffix = diff >= 0 ? "ago" : "from now";
  if (abs < 45_000) return diff >= 0 ? "just now" : "in a moment";
  const mins = Math.round(abs / 60_000);
  if (mins < 60) return `${mins}m ${suffix}`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ${suffix}`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ${suffix}`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateShort(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatTimeOnly(iso: string | Date | null | undefined, timeZone?: string): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone && isValidTimeZone(timeZone) ? timeZone : undefined,
      hour: "numeric",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toLocaleTimeString();
  }
}

/** Preview how a phone number will be stored (returns null when not valid). */
export function previewPhone(raw: string, country = ""): string | null {
  if (!raw || raw.trim().length < 5) return null;
  try {
    return normalizePhone(raw, dialCodeForCountry(country));
  } catch (err) {
    if (err instanceof PhoneError) return null;
    return null;
  }
}

export function displayPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const clean = phone.trim();
  if (clean.endsWith("@lid")) return "Private WhatsApp ID";
  const stripped = clean.replace(/@s\.whatsapp\.net$/i, "");
  if (!stripped.startsWith("+")) return stripped;
  const digits = stripped.slice(1);
  if (digits.length <= 10) return stripped;
  return `${stripped.slice(0, 4)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`.trim();
}

export function planIntervalLabel(interval: string): string {
  if (interval === "monthly") return "/month";
  if (interval === "yearly" || interval === "annual") return "/year";
  return "";
}

/** All IANA timezones supported by the browser, with a curated set first. */
export const COMMON_TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "UTC",
  "Africa/Abidjan",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Africa/Cairo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "UTC",
];

export function allTimezones(): string[] {
  let zones: string[] = [];
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
    if (supported) zones = supported("timeZone");
  } catch {
    zones = [];
  }
  const set = new Set<string>([...COMMON_TIMEZONES, ...zones]);
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function timezoneLabel(tz: string): string {
  const now = new Date();
  try {
    const offset =
      new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
        .formatToParts(now)
        .find((p) => p.type === "timeZoneName")?.value ?? "";
    return `${tz.replace(/_/g, " ")} (${offset || "UTC"})`;
  } catch {
    return tz;
  }
}

export function greetingForNow(timeZone: string): string {
  try {
    const hour = Number(
      new Intl.DateTimeFormat("en-US", { timeZone: timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date()),
    );
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  } catch {
    return "Hello";
  }
}

export function longDateNow(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(new Date());
  } catch {
    return new Date().toLocaleDateString();
  }
}
