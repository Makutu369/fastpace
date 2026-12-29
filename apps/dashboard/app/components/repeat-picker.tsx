import * as React from "react";
import { Repeat } from "lucide-react";
import { cn } from "~/lib/utils";
import { formatScheduleTime } from "~/lib/format";

export type RepeatFrequency = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface RepeatRule {
  frequency: Exclude<RepeatFrequency, "none">;
  count: number;
}

const FREQUENCIES: Array<{ id: RepeatFrequency; label: string }> = [
  { id: "none", label: "Once" },
  { id: "daily", label: "Daily" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
];

const COUNT_PRESETS = [2, 3, 5, 7, 10, 14];

export function computeRepeatDates(start: Date, frequency: RepeatFrequency, count: number): Date[] {
  if (frequency === "none" || count <= 1) return [start];
  const dates: Date[] = [];
  const cur = new Date(start.getTime());
  dates.push(new Date(cur.getTime()));

  while (dates.length < count) {
    if (frequency === "daily") {
      cur.setDate(cur.getDate() + 1);
    } else if (frequency === "weekdays") {
      cur.setDate(cur.getDate() + 1);
      while (cur.getDay() === 0 || cur.getDay() === 6) {
        cur.setDate(cur.getDate() + 1);
      }
    } else if (frequency === "weekly") {
      cur.setDate(cur.getDate() + 7);
    } else if (frequency === "monthly") {
      cur.setMonth(cur.getMonth() + 1);
    }
    dates.push(new Date(cur.getTime()));
  }
  return dates;
}

function frequencyLabel(freq: RepeatFrequency): string {
  switch (freq) {
    case "daily":
      return "every day";
    case "weekdays":
      return "Mon–Fri";
    case "weekly":
      return "every week";
    case "monthly":
      return "every month";
    default:
      return "once";
  }
}

export function RepeatPicker({
  frequency,
  count,
  onChange,
  startDate,
  timeZone,
}: {
  frequency: RepeatFrequency;
  count: number;
  onChange: (next: { frequency: RepeatFrequency; count: number }) => void;
  startDate: Date | null;
  timeZone: string;
}) {
  const dates = React.useMemo(() => {
    if (!startDate || Number.isNaN(startDate.getTime()) || frequency === "none") return [];
    return computeRepeatDates(startDate, frequency, count);
  }, [startDate, frequency, count]);

  const lastDate = dates.length > 0 ? dates[dates.length - 1] : null;

  return (
    <div className="space-y-3 rounded-2xl bg-paper-deep/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px] font-medium text-white">
          <Repeat className="size-3.5 text-ink-mute" />
          <span>Repeat</span>
        </div>
        <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-white/[0.06] p-1" role="group" aria-label="Repeat frequency">
          {FREQUENCIES.map((item) => {
            const active = frequency === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange({ frequency: item.id, count: item.id === "none" ? 1 : Math.max(2, count) })}
                aria-pressed={active}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition",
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
        <div className="space-y-2.5 border-t border-line-soft pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] text-ink-mute">How many times?</span>
            <div className="flex flex-wrap items-center gap-1">
              {COUNT_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChange({ frequency, count: n })}
                  aria-pressed={count === n}
                  className={cn(
                    "inline-flex h-7 min-w-[36px] items-center justify-center rounded-full px-2.5 font-mono text-[12px] font-medium tabular transition",
                    count === n ? "bg-white text-[#0e0e0e]" : "bg-surface text-ink-soft hover:bg-surface-raised hover:text-white",
                  )}
                >
                  {n}×
                </button>
              ))}
            </div>
          </div>

          <div className="text-[12px] text-ink-mute">
            Sends <span className="font-medium text-ink-soft">{count} times</span> · {frequencyLabel(frequency)}
            {lastDate ? (
              <>
                {" "}
                · ends <span className="font-medium text-ink-soft">{formatScheduleTime(lastDate, timeZone)}</span>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
