import { localInputFromParts, zonedParts, zonedTimeToUtc } from "./datetime";

export type RepeatFrequency = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface RepeatSettings {
  frequency: RepeatFrequency;
  /** Extra send times (minutes from midnight, local) for repeating posts. */
  times: number[];
  /** Days of the week (0 = Sunday … 6 = Saturday) for weekly repeats. Empty = same day as start. */
  weekdays: number[];
  /** Total occurrences (including the first send). */
  count: number;
}

export const DEFAULT_REPEAT: RepeatSettings = {
  frequency: "none",
  times: [],
  weekdays: [],
  count: 3,
};

/** "8:00 AM" for a minutes-from-midnight value. */
export function timeLabel(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const date = new Date(Date.UTC(2000, 0, 1, h, m));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function minutesFromParts(hour: number, minute: number): number {
  return ((hour % 24) + 24) % 24 * 60 + minute;
}

export function minutesToTimeInput(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const safe = ((Math.round(minutes) % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
}

export function timeInputToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) return null;
  return minutesFromParts(hour, minute);
}

/** Wall-clock minutes from midnight for a Date in the given timezone. */
export function localMinutes(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  return minutesFromParts(parts.hour, parts.minute);
}

/**
 * Expands a schedule into the exact list of send times, in chronological order.
 *
 * All times (the start time plus any extra daily times) apply to each
 * occurrence day. Times that have already passed on the start day are skipped
 * so "twice daily at 9 and 6" starting at 6 PM posts at 6 PM today and 9 AM
 * + 6 PM from tomorrow. The `timeZone` decides which wall-clock a day/time
 * maps to, matching what the user picked in the composer.
 */
export function computeRepeatDates(
  start: Date,
  frequency: RepeatFrequency | RepeatSettings,
  countOrStartMinute?: number,
  timeZone = "UTC",
): Date[] {
  const settings: RepeatSettings =
    typeof frequency === "string"
      ? { frequency, times: [], weekdays: [], count: typeof countOrStartMinute === "number" ? countOrStartMinute : 1 }
      : frequency;

  if (settings.frequency === "none") return [new Date(start.getTime())];

  const startParts = zonedParts(start, timeZone);
  const startMinute = minutesFromParts(startParts.hour, startParts.minute);
  const allTimes = Array.from(new Set([startMinute, ...settings.times]))
    .filter((m) => Number.isFinite(m) && m >= 0 && m < 24 * 60)
    .sort((a, b) => a - b);
  const total = Math.max(1, Math.floor(settings.count));
  const startDow = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day)).getUTCDay();
  const weeklyDays =
    settings.weekdays.length > 0
      ? Array.from(new Set(settings.weekdays)).sort((a, b) => a - b)
      : [startDow];

  const results: Date[] = [];
  const seen = new Set<number>();
  let offsetDays = 0;
  let monthOffset = 0;

  for (let step = 0; results.length < total && step < 2000; step += 1) {
    let year: number;
    let month: number;
    let day: number;

    if (settings.frequency === "monthly") {
      const cursor = new Date(Date.UTC(startParts.year, startParts.month - 1 + monthOffset, 1));
      monthOffset += 1;
      year = cursor.getUTCFullYear();
      month = cursor.getUTCMonth() + 1;
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      // Skip months that don't have the chosen day (e.g. the 31st in February).
      if (startParts.day > daysInMonth) continue;
      day = startParts.day;
    } else {
      const cursor = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + offsetDays));
      offsetDays += 1;
      const dow = cursor.getUTCDay();
      if (settings.frequency === "weekdays" && (dow === 0 || dow === 6)) continue;
      if (settings.frequency === "weekly" && !weeklyDays.includes(dow)) continue;
      year = cursor.getUTCFullYear();
      month = cursor.getUTCMonth() + 1;
      day = cursor.getUTCDate();
    }

    for (const minute of allTimes) {
      if (results.length >= total) break;
      const when = zonedTimeToUtc(
        localInputFromParts(year, month, day, Math.floor(minute / 60), minute % 60),
        timeZone,
      );
      if (!when) continue;
      if (when.getTime() < start.getTime()) continue;
      const key = when.getTime();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(when);
    }
  }
  return results;
}
