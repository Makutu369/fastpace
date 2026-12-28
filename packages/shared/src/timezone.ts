export const DEFAULT_TIMEZONE = "Africa/Lagos";

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function assertTimeZone(tz: string): string {
  if (!isValidTimeZone(tz)) throw new Error(`Invalid timezone: ${tz}`);
  return tz;
}

function partsInTimeZone(date: Date, timeZone: string): Record<string, number> {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const out: Record<string, number> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out;
}

/** Offset in ms to add to UTC to get local time in timeZone at date. */
export function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = partsInTimeZone(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convert a wall-clock date/time in an IANA timezone to a UTC Date. */
export function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  let offset = getTimeZoneOffsetMs(guess, timeZone);
  let result = new Date(guess.getTime() - offset);
  const offset2 = getTimeZoneOffsetMs(result, timeZone);
  if (offset2 !== offset) {
    offset = offset2;
    result = new Date(guess.getTime() - offset);
  }
  return result;
}

/**
 * Parse a local datetime string ("YYYY-MM-DDTHH:mm" from datetime-local) in the
 * given timezone into a UTC Date.
 */
export function localInputToUtc(local: string, timeZone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local.trim());
  if (!m) throw new Error("Invalid date/time");
  assertTimeZone(timeZone);
  const [, y, mo, d, h, mi] = m;
  const date = zonedToUtc(Number(y), Number(mo), Number(d), Number(h), Number(mi), timeZone);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid date/time");
  return date;
}

/** Convert a UTC ISO string to "YYYY-MM-DDTHH:mm" in the given timezone. */
export function utcToLocalInput(iso: string | Date, timeZone: string): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  assertTimeZone(timeZone);
  const p = partsInTimeZone(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatDateTime(
  value: string | Date | null | undefined,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...options,
  }).format(date);
}

/** UTC boundaries for the calendar month in timeZone containing now. */
export function getMonthRangeUtc(timeZone: string, now = new Date()): { start: Date; end: Date } {
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const p = partsInTimeZone(now, tz);
  const start = zonedToUtc(p.year, p.month, 1, 0, 0, tz);
  const end =
    p.month === 12
      ? zonedToUtc(p.year + 1, 1, 1, 0, 0, tz)
      : zonedToUtc(p.year, p.month + 1, 1, 0, 0, tz);
  return { start, end };
}

export function formatDayLabel(value: string | Date, timeZone: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const tz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const now = new Date();
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  if (dayKey(date) === dayKey(now)) return "Today";
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (dayKey(date) === dayKey(tomorrow)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(date);
}
