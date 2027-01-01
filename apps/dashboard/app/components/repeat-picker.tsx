import * as React from "react";
import { Clock3, Plus, Repeat, X } from "lucide-react";
import { Button } from "~/components/shadcn/button";
import { Input } from "~/components/shadcn/input";
import { Tabs, TabsList, TabsTrigger } from "~/components/shadcn/tabs";
import { cn } from "~/lib/utils";
import { formatScheduleTime } from "~/lib/format";
import { localInputFromParts, zonedParts, zonedTimeToUtc } from "~/lib/datetime";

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

const FREQUENCIES: Array<{ id: RepeatFrequency; label: string }> = [
  { id: "none", label: "Once" },
  { id: "daily", label: "Daily" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
];

const COUNT_PRESETS = [2, 3, 5, 7, 10, 14, 30];

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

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

function frequencyLabel(freq: RepeatFrequency, weekdays: number[]): string {
  switch (freq) {
    case "daily":
      return "every day";
    case "weekdays":
      return "every weekday";
    case "weekly":
      if (weekdays.length === 0) return "every week";
      if (weekdays.length === 1) return `every ${WEEKDAY_LONG[weekdays[0]]}`;
      return `every ${weekdays.map((d) => WEEKDAY_SHORT[d]).join(", ")}`;
    case "monthly":
      return "every month";
    default:
      return "once";
  }
}

export function RepeatPicker({
  settings,
  onChange,
  startDate,
  timeZone,
  onChangeStart,
}: {
  settings: RepeatSettings;
  onChange: (next: RepeatSettings) => void;
  startDate: Date | null;
  timeZone: string;
  /** When provided, the first send time can be edited in place. */
  onChangeStart?: (next: Date) => void;
}) {
  const { frequency, times, weekdays, count } = settings;
  const startMinute = startDate && !Number.isNaN(startDate.getTime()) ? localMinutes(startDate, timeZone) : null;
  const startDow = React.useMemo(() => {
    if (!startDate || Number.isNaN(startDate.getTime())) return null;
    const p = zonedParts(startDate, timeZone);
    return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  }, [startDate, timeZone]);

  const dates = React.useMemo(() => {
    if (!startDate || Number.isNaN(startDate.getTime()) || frequency === "none") return [];
    return computeRepeatDates(startDate, settings, undefined, timeZone);
  }, [startDate, settings, frequency, timeZone]);

  const lastDate = dates.length > 0 ? dates[dates.length - 1] : null;
  const totalSends = frequency === "none" ? 1 : dates.length;

  function update(patch: Partial<RepeatSettings>) {
    onChange({ ...settings, ...patch });
  }

  function setExtraTimes(next: number[]) {
    const unique = Array.from(new Set(next))
      .filter((m) => m >= 0 && m < 24 * 60 && m !== startMinute)
      .sort((a, b) => a - b);
    update({ times: unique });
  }

  function addTime() {
    let candidate = 18 * 60;
    if (times.length > 0) {
      candidate = Math.min(23 * 60 + 30, times[times.length - 1] + 3 * 60);
    } else if (startMinute === candidate) {
      candidate = 9 * 60;
    }
    while (candidate === startMinute || times.includes(candidate)) {
      candidate += 60;
      if (candidate >= 24 * 60) candidate = 0;
    }
    setExtraTimes([...times, candidate]);
  }

  function changeStartTime(value: string) {
    if (!onChangeStart || !startDate) return;
    const minutes = timeInputToMinutes(value);
    if (minutes == null) return;
    const p = zonedParts(startDate, timeZone);
    const next = zonedTimeToUtc(
      localInputFromParts(p.year, p.month, p.day, Math.floor(minutes / 60), minutes % 60),
      timeZone,
    );
    if (next && next.getTime() !== startDate.getTime()) {
      onChangeStart(next);
      // An extra time that now matches the first send is redundant.
      if (times.includes(minutes)) setExtraTimes(times.filter((m) => m !== minutes));
    }
  }

  const orderedTimes = [startMinute, ...times].filter((m): m is number => m != null);
  const sortedTimes = Array.from(new Set(orderedTimes)).sort((a, b) => a - b);

  return (
    <div className="border-t border-line-soft pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px] font-medium text-white">
          <Repeat className="size-3.5 text-ink-mute" aria-hidden="true" />
          <span>Repeat</span>
        </div>
        <Tabs
          value={frequency}
          onValueChange={(value) => {
            const next = value as RepeatFrequency;
            update({ frequency: next, count: next === "none" ? 1 : Math.max(2, count) });
          }}
          className="max-w-full gap-0"
        >
          <TabsList
            aria-label="Repeat frequency"
            className="no-scrollbar flex h-9 max-w-full items-center justify-start gap-1 overflow-x-auto rounded-lg border border-white/[0.08] bg-white/[0.035] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            {FREQUENCIES.map((item) => (
              <TabsTrigger
                key={item.id}
                value={item.id}
                className="h-full shrink-0 rounded-md border-transparent px-3 text-[12.5px] font-medium text-ink-mute shadow-none transition-colors hover:text-ink-soft focus-visible:ring-2 dark:text-ink-mute data-[state=active]:border-transparent data-[state=active]:bg-white/[0.09] data-[state=active]:text-white data-[state=active]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.35)] dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-white/[0.09] dark:data-[state=active]:text-white"
              >
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {frequency !== "none" ? (
        <div className="mt-4 space-y-4 border-t border-white/[0.05] pt-4">
          {/* Times each day */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] text-ink-mute">
                Times each day <span className="text-ink-mute/70">({sortedTimes.length}×)</span>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={addTime}
                className="h-7 gap-1 rounded-full px-2.5 text-[12px]"
              >
                <Plus className="size-3.5" aria-hidden="true" /> Add time
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {startMinute != null ? (
                <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-2.5 text-[#0e0e0e]">
                  <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                  {onChangeStart ? (
                    <Input
                      type="time"
                      aria-label="First send time"
                      value={minutesToTimeInput(startMinute)}
                      onChange={(e) => changeStartTime(e.target.value)}
                      className="h-7 w-[82px] border-0 bg-transparent p-0 font-mono text-[12.5px] font-semibold tabular text-[#0e0e0e] shadow-none focus-visible:ring-0 [color-scheme:light]"
                    />
                  ) : (
                    <span className="font-mono text-[12.5px] font-semibold tabular">{timeLabel(startMinute)}</span>
                  )}
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#0e0e0e]/55">First</span>
                </span>
              ) : null}

              {times.map((m) => (
                <span
                  key={m}
                  className="inline-flex h-9 items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] pl-2.5 pr-1 text-ink-soft"
                >
                  <Clock3 className="size-3.5 shrink-0 text-ink-mute" aria-hidden="true" />
                  <Input
                    type="time"
                    aria-label={`Send time ${timeLabel(m)}`}
                    value={minutesToTimeInput(m)}
                    onChange={(e) => {
                      const next = timeInputToMinutes(e.target.value);
                      if (next == null) return;
                      setExtraTimes(times.map((t) => (t === m ? next : t)));
                    }}
                    className="h-7 w-[78px] border-0 bg-transparent p-0 font-mono text-[12.5px] font-medium tabular text-ink-soft shadow-none focus-visible:ring-0 [color-scheme:dark]"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${timeLabel(m)}`}
                    onClick={() => setExtraTimes(times.filter((t) => t !== m))}
                    className="size-6 rounded-full text-ink-mute"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </Button>
                </span>
              ))}
            </div>
            <p className="text-[12px] leading-relaxed text-ink-mute">
              {times.length === 0
                ? "One post a day. Add a time to send more than once each day."
                : `Posts go out ${sortedTimes.length} times each day at ${sortedTimes.map(timeLabel).join(", ")}.`}
            </p>
          </div>

          {/* Weekly: pick the days */}
          {frequency === "weekly" ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12.5px] text-ink-mute">Send on</span>
              <div className="flex items-center gap-1" role="group" aria-label="Days of the week">
                {WEEKDAY_SHORT.map((label, day) => {
                  const active = weekdays.length === 0 ? day === startDow : weekdays.includes(day);
                  return (
                    <Button
                      key={day}
                      type="button"
                      variant={active ? "default" : "secondary"}
                      size="icon-sm"
                      aria-label={WEEKDAY_LONG[day]}
                      aria-pressed={active}
                      onClick={() => {
                        const current = weekdays.length === 0 && startDow != null ? [startDow] : weekdays;
                        const next = current.includes(day)
                          ? current.filter((d) => d !== day)
                          : [...current, day];
                        update({ weekdays: next.sort((a, b) => a - b) });
                      }}
                      className="size-8 rounded-full p-0 text-[12px] font-semibold"
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* How many times */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] text-ink-mute">Total sends</span>
            <div className="flex flex-wrap items-center gap-1">
              {COUNT_PRESETS.map((n) => (
                <Button
                  key={n}
                  type="button"
                  variant={count === n ? "default" : "secondary"}
                  size="sm"
                  onClick={() => update({ count: n })}
                  aria-pressed={count === n}
                  className="h-7 min-w-[36px] rounded-full px-2.5 font-mono text-[12px] font-medium tabular"
                >
                  {n}×
                </Button>
              ))}
              <label className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] pl-2.5 pr-1 text-[12px] text-ink-mute">
                <span className="sr-only">Custom number of sends</span>
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={count}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (!Number.isFinite(next)) return;
                    update({ count: Math.min(365, Math.max(1, Math.round(next))) });
                  }}
                  className="h-6 w-10 border-0 bg-transparent p-0 text-right font-mono text-[12px] tabular text-white shadow-none focus-visible:ring-0"
                  aria-label="Number of sends"
                />
                <span>×</span>
              </label>
            </div>
          </div>

          <div className="border-t border-line-soft pt-3 text-[12px] leading-relaxed text-ink-mute">
            <span className="font-semibold text-ink-soft">{totalSends}</span>{" "}
            {totalSends === 1 ? "post" : "posts"} · {frequencyLabel(frequency, weekdays)}
            {sortedTimes.length > 0 ? ` at ${sortedTimes.map(timeLabel).join(", ")}` : ""}
            {lastDate ? (
              <>
                {" · ends "}
                <span className="font-medium text-ink-soft">{formatScheduleTime(lastDate, timeZone)}</span>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
