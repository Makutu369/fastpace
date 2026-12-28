/**
 * Timezone-aware helpers for the schedule composer.
 *
 * The API stores everything in UTC; the dashboard lets people pick wall-clock
 * times in the workspace's timezone and converts them here.
 */

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  }
  const parts = fmt.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const rawHour = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: get("minute"),
    second: get("second"),
  };
}

export function localInputFromParts(year: number, month: number, day: number, hour: number, minute: number): string {
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

/** Convert a `datetime-local` wall-clock value in `timeZone` to the matching UTC Date. */
export function zonedTimeToUtc(local: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(local);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] ?? 0);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;

  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  const p1 = zonedParts(new Date(wall), timeZone);
  const asUtc1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  const offset1 = asUtc1 - wall;
  let ts = wall - offset1;
  const p2 = zonedParts(new Date(ts), timeZone);
  const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  const offset2 = asUtc2 - ts;
  if (offset2 !== offset1) ts = wall - offset2;
  return new Date(ts);
}

export function utcToZonedInput(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return localInputFromParts(p.year, p.month, p.day, p.hour, p.minute);
}

export type QuickTime = "in1h" | "tonight" | "tomorrow9" | "monday9";

function addDays(year: number, month: number, day: number, days: number) {
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function weekday(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function quickScheduleLocal(kind: QuickTime, timeZone: string): string {
  const now = new Date();
  const p = zonedParts(now, timeZone);
  const at = (year: number, month: number, day: number, hour: number, minute: number) =>
    zonedTimeToUtc(localInputFromParts(year, month, day, hour, minute), timeZone);

  if (kind === "in1h") {
    const rounded = Math.ceil((Date.now() + 60 * 60 * 1000) / (5 * 60 * 1000)) * (5 * 60 * 1000);
    return utcToZonedInput(new Date(rounded), timeZone);
  }

  if (kind === "tonight") {
    let target = { year: p.year, month: p.month, day: p.day };
    let candidate = at(target.year, target.month, target.day, 20, 0);
    if (!candidate || candidate.getTime() <= now.getTime() + 5 * 60 * 1000) {
      target = addDays(p.year, p.month, p.day, 1);
      candidate = at(target.year, target.month, target.day, 20, 0);
    }
    return candidate ? utcToZonedInput(candidate, timeZone) : localInputFromParts(p.year, p.month, p.day, 20, 0);
  }

  if (kind === "tomorrow9") {
    const target = addDays(p.year, p.month, p.day, 1);
    return localInputFromParts(target.year, target.month, target.day, 9, 0);
  }

  // Next Monday at 9:00 (or today if it's Monday and still early enough).
  const delta = (1 - weekday(p.year, p.month, p.day) + 7) % 7;
  let target = addDays(p.year, p.month, p.day, delta);
  if (delta === 0) {
    const candidate = at(target.year, target.month, target.day, 9, 0);
    if (!candidate || candidate.getTime() <= now.getTime() + 5 * 60 * 1000) {
      target = addDays(target.year, target.month, target.day, 7);
    }
  }
  return localInputFromParts(target.year, target.month, target.day, 9, 0);
}

/** Default "later" slot: about an hour from now, rounded up to the next 5 minutes. */
export function defaultScheduleLocal(timeZone: string): string {
  const rounded = Math.ceil((Date.now() + 60 * 60 * 1000) / (5 * 60 * 1000)) * (5 * 60 * 1000);
  return utcToZonedInput(new Date(rounded), timeZone);
}

export function quickTimeLabel(kind: QuickTime): string {
  switch (kind) {
    case "in1h":
      return "In 1 hour";
    case "tonight":
      return "Tonight, 8 PM";
    case "tomorrow9":
      return "Tomorrow, 9 AM";
    case "monday9":
      return "Next Monday, 9 AM";
  }
}
