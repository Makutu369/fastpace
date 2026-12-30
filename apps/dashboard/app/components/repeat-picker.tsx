import * as React from "react";
import { Clock3, Plus, Repeat, X } from "lucide-react";
import { cn } from "~/lib/utils";
import { formatScheduleTime } from "~/lib/format";

export type RepeatFrequency = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface RepeatSettings {
  frequency: RepeatFrequency;
  /** Extra send times (minutes from midnight, local) for daily/weekday repeats. */
  times: number[];
  /** Days of the week (0 = Sunday … 6 = Saturday) for weekly repeats. Empty = same day as start. */
  weekdays: number[];
  /** Number of occurrences (not counting the start send). */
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
  { id: "daily", label: "Every day" },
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

/**
 * Expands a schedule into the exact list of send times.
 *
 * The first occurrence is always the start date the user picked. Subsequent
 * occurrences follow the rule: extra times land on the same day, and
 * weekly/monthly repeats move the day forward instead of piling up.
 */
export function computeRepeatDates(
  start: Date,
  frequency: RepeatFrequency | RepeatSettings,
  countOrStartMinute?: number,
): Date[] {
  const settings: RepeatSettings =
    typeof frequency === "string"
      ? { frequency, times: [], weekdays: [], count: typeof countOrStartMinute === "number" ? countOrStartMinute : 1 }
      : frequency;

  if (settings.frequency === "none") return [new Date(start.getTime())];

  const startMinute = start.getUTCHours() * 60 + start.getUTCMinutes();
  const extraTimes = Array.from(new Set(settings.times))
    .filter((m) => m !== startMinute)
    .sort((a, b) => a - b);
  const total = Math.max(1, Math.floor(settings.count));

  const days: Date[] = [];
  const cursor = new Date(start.getTime());
  let guard = 0;

  const addDay = (d: Date) => {
    const next = new Date(d.getTime());
    next.setUTCDate(next.getUTCDate() + 1);
    return next;
  };

  const weeklyDays =
    settings.weekdays.length > 0
      ? Array.from(new Set(settings.weekdays)).sort((a, b) => a - b)
      : [start.getUTCDay()];

  while (days.length < total && guard < 500) {
    guard++;
    if (settings.frequency === "weekly") {
      const dow = cursor.getUTCDay();
      if (weeklyDays.includes(dow)) {
        const anchored = new Date(start.getTime());
        anchored.setUTCFullYear(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate());
        days.push(anchored);
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      continue;
    }
    if (settings.frequency === "weekdays") {
      const dow = cursor.getUTCDay();
      if (dow !== 0 && dow !== 6) {
        const anchored = new Date(start.getTime());
        anchored.setUTCFullYear(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate());
        days.push(anchored);
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      continue;
    }
    days.push(new Date(cursor.getTime()));
    if (settings.frequency === "monthly") {
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    } else {
      const next = addDay(cursor);
      cursor.setTime(next.getTime());
    }
  }

  const times: Date[] = [];
  outer: for (const day of days) {
    if (times.length === 0) {
      times.push(new Date(day.getTime()));
    } else {
      for (const m of [startMinute, ...extraTimes]) {
        const t = new Date(day.getTime());
        t.setUTCHours(Math.floor(m / 60), m % 60, 0, 0);
        times.push(t);
        if (times.length >= total) break outer;
      }
    }
  }
  return times;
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
  tone = "dark",
}: {
  settings: RepeatSettings;
  onChange: (next: RepeatSettings) => void;
  startDate: Date | null;
  timeZone: string;
  tone?: "dark" | "light";
}) {
  const { frequency, times, weekdays, count } = settings;
  const light = tone === "light";
  const [adding, setAdding] = React.useState(false);
  const [draftTime, setDraftTime] = React.useState("18:00");

  const dates = React.useMemo(() => {
    if (!startDate || Number.isNaN(startDate.getTime()) || frequency === "none") return [];
    return computeRepeatDates(startDate, settings);
  }, [startDate, settings, frequency]);

  const lastDate = dates.length > 0 ? dates[dates.length - 1] : null;
  const totalSends = frequency === "none" ? 1 : dates.length;

  function update(patch: Partial<RepeatSettings>) {
    onChange({ ...settings, ...patch });
  }

  function commitExtraTime() {
    const m = /^(\d{1,2}):(\d{2})$/.exec(draftTime.trim());
    if (!m) return;
    const minutes = minutesFromParts(Number(m[1]), Number(m[2]));
    if (times.includes(minutes)) {
      setAdding(false);
      return;
    }
    update({ times: [...times, minutes].sort((a, b) => a - b) });
    setAdding(false);
    setDraftTime("18:00");
  }

  const isMultiTime = frequency === "daily" || frequency === "weekdays";

  return (
    <div className={cn("rounded-2xl border p-3.5", light ? "border-line-soft bg-paper" : "border-line-soft bg-paper-deep/60")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={cn("flex items-center gap-2 text-[13px] font-medium", light ? "text-ink" : "text-white")}>
          <Repeat className="size-3.5 text-ink-mute" aria-hidden="true" />
          <span>Repeat</span>
        </div>
        <div
          className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-white/[0.06] p-1"
          role="group"
          aria-label="Repeat frequency"
        >
          {FREQUENCIES.map((item) => {
            const active = frequency === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => update({ frequency: item.id, count: item.id === "none" ? 1 : Math.max(2, count) })}
                aria-pressed={active}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition focus-visible:outline-2 focus-visible:outline-brand-bright",
                  active ? "bg-surface-raised text-white" : "text-ink-mute hover:text-ink-soft",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {frequency !== "none" ? (
        <div className="mt-3 space-y-3 border-t border-line-soft pt-3">
          {/* Weekly: pick the days */}
          {frequency === "weekly" ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12.5px] text-ink-mute">Send on</span>
              <div className="flex items-center gap-1" role="group" aria-label="Days of the week">
                {WEEKDAY_SHORT.map((label, day) => {
                  const active = weekdays.length === 0 ? day === startDate?.getUTCDay() : weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-label={WEEKDAY_LONG[day]}
                      aria-pressed={active}
                      onClick={() => {
                        const current = weekdays.length === 0 && startDate ? [startDate.getUTCDay()] : weekdays;
                        const next = current.includes(day)
                          ? current.filter((d) => d !== day)
                          : [...current, day];
                        update({ weekdays: next.sort((a, b) => a - b) });
                      }}
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full text-[11.5px] font-semibold transition",
                        active
                          ? "bg-white text-[#0e0e0e]"
                          : "bg-surface text-ink-mute hover:bg-surface-raised hover:text-white",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Extra send times (multi-time per day) */}
          {isMultiTime ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] text-ink-mute">Also send at</span>
                {!adding ? (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium text-ink-soft transition hover:bg-white/[0.07] hover:text-white"
                  >
                    <Plus className="size-3.5" aria-hidden="true" /> Add time
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {startDate ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-white/90 px-2.5 font-mono text-[11.5px] font-semibold tabular text-[#0e0e0e]">
                    <Clock3 className="size-3" aria-hidden="true" />
                    {timeLabel(startDate.getUTCHours() * 60 + startDate.getUTCMinutes())}
                  </span>
                ) : null}
                {times.map((m) => (
                  <span
                    key={m}
                    className="group inline-flex h-7 items-center gap-1 rounded-full bg-surface px-2.5 font-mono text-[11.5px] font-medium tabular text-ink-soft"
                  >
                    {timeLabel(m)}
                    <button
                      type="button"
                      aria-label={`Remove ${timeLabel(m)}`}
                      onClick={() => update({ times: times.filter((t) => t !== m) })}
                      className="rounded-full p-0.5 text-ink-mute transition hover:bg-white/10 hover:text-white"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}

                {adding ? (
                  <span className="inline-flex items-center gap-1">
                    <input
                      type="time"
                      autoFocus
                      value={draftTime}
                      onChange={(e) => setDraftTime(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitExtraTime();
                        }
                        if (e.key === "Escape") setAdding(false);
                      }}
                      aria-label="Additional send time"
                      className="h-7 rounded-full border border-line-soft bg-white/[0.05] px-2 font-mono text-[11.5px] text-white focus:border-white/25 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={commitExtraTime}
                      className="rounded-full bg-white px-2 py-1 text-[11.5px] font-semibold text-[#0e0e0e]"
                    >
                      Add
                    </button>
                  </span>
                ) : times.length === 0 ? (
                  <span className="text-[12px] text-ink-mute">Once a day for now.</span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* How many times */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] text-ink-mute">How many times?</span>
            <div className="flex flex-wrap items-center gap-1">
              {COUNT_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => update({ count: n })}
                  aria-pressed={count === n}
                  className={cn(
                    "inline-flex h-7 min-w-[36px] items-center justify-center rounded-full px-2.5 font-mono text-[12px] font-medium tabular transition",
                    count === n
                      ? "bg-white text-[#0e0e0e]"
                      : "bg-surface text-ink-soft hover:bg-surface-raised hover:text-white",
                  )}
                >
                  {n}×
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white/[0.03] px-3 py-2 text-[12px] leading-relaxed text-ink-mute">
            <span className="font-medium text-ink-soft">{totalSends}</span>{" "}
            {totalSends === 1 ? "message" : "messages"} · {frequencyLabel(frequency, weekdays)}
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
