import * as React from "react";
import { CalendarClock, ChevronLeft, ChevronRight, Clock3, Info, Send, Zap } from "lucide-react";
import { computeRepeatDates, RepeatPicker, type RepeatSettings } from "~/components/repeat-picker";
import { formatScheduleTime } from "~/lib/format";
import {
  localInputFromParts,
  quickScheduleLocal,
  quickTimeLabel,
  utcToZonedInput,
  zonedParts,
  zonedTimeToUtc,
  type QuickTime,
} from "~/lib/datetime";
import { cn } from "~/lib/utils";

const QUICK_TIMES: QuickTime[] = ["in1h", "tonight", "tomorrow9", "monday9"];
const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface SchedulePanelProps {
  mode: "later" | "now";
  onModeChange: (mode: "later" | "now") => void;
  accountConnected: boolean;
  accountLabel?: string;
  timeZone: string;
  currentLocalTime: string;
  whenLocal: string;
  onWhenLocalChange: (value: string) => void;
  repeat: RepeatSettings;
  onRepeatChange: (next: RepeatSettings) => void;
  targetKind: "message" | "group" | "status";
}

export function SchedulePanel({
  mode,
  onModeChange,
  accountConnected,
  accountLabel,
  timeZone,
  currentLocalTime,
  whenLocal,
  onWhenLocalChange,
  repeat,
  onRepeatChange,
  targetKind,
}: SchedulePanelProps) {
  const whenUtc = React.useMemo(() => (whenLocal ? zonedTimeToUtc(whenLocal, timeZone) : null), [whenLocal, timeZone]);
  const whenInFuture = !!whenUtc && whenUtc.getTime() > Date.now() + 5_000;

  const whenMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(whenLocal);
  const selectedDate = whenMatch
    ? { year: Number(whenMatch[1]), month: Number(whenMatch[2]), day: Number(whenMatch[3]) }
    : null;
  const selectedHour = whenMatch ? Number(whenMatch[4]) : 9;
  const selectedMinute = whenMatch ? Number(whenMatch[5]) : 0;

  const nowParts = zonedParts(new Date(), timeZone);
  const todayUtc = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);

  const [calMonth, setCalMonth] = React.useState(() => ({
    year: selectedDate?.year ?? nowParts.year,
    month: selectedDate?.month ?? nowParts.month,
  }));

  // Follow the selected day when it moves outside the visible month (quick
  // presets, time chip edits, links).
  const selectedYear = selectedDate?.year;
  const selectedMonth = selectedDate?.month;
  React.useEffect(() => {
    if (selectedYear == null || selectedMonth == null) return;
    setCalMonth((prev) =>
      prev.year === selectedYear && prev.month === selectedMonth ? prev : { year: selectedYear, month: selectedMonth },
    );
  }, [selectedYear, selectedMonth]);

  const repeatDates = React.useMemo(() => {
    if (mode !== "later" || !whenUtc) return [];
    if (repeat.frequency === "none") return [whenUtc];
    return computeRepeatDates(whenUtc, repeat, undefined, timeZone);
  }, [whenUtc, repeat, mode, timeZone]);

  const markedDays = React.useMemo(() => {
    const set = new Set<string>();
    for (const date of repeatDates) {
      const p = zonedParts(date, timeZone);
      set.add(`${p.year}-${p.month}-${p.day}`);
    }
    return set;
  }, [repeatDates, timeZone]);

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(calMonth.year, calMonth.month - 1, 1)));
  const firstWeekday = (new Date(Date.UTC(calMonth.year, calMonth.month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(calMonth.year, calMonth.month, 0)).getUTCDate();
  const calendarDays: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const prevMonthDisabled =
    calMonth.year < nowParts.year || (calMonth.year === nowParts.year && calMonth.month <= nowParts.month);

  const pad = (n: number) => String(n).padStart(2, "0");
  const timeInputValue = `${pad(selectedHour)}:${pad(selectedMinute)}`;

  function setWhenDate(year: number, month: number, day: number) {
    onWhenLocalChange(localInputFromParts(year, month, day, selectedHour, selectedMinute));
  }

  function setWhenTime(value: string) {
    const m = /^(\d{1,2}):(\d{2})/.exec(value.trim());
    if (!m) return;
    const hour = Math.min(23, Number(m[1]));
    const minute = Math.min(59, Number(m[2]));
    const d = selectedDate ?? { year: nowParts.year, month: nowParts.month, day: nowParts.day };
    onWhenLocalChange(localInputFromParts(d.year, d.month, d.day, hour, minute));
  }

  function applyQuickTime(q: QuickTime) {
    onWhenLocalChange(quickScheduleLocal(q, timeZone));
  }

  function shiftMonth(delta: number) {
    setCalMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month - 1 + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
    });
  }

  function handleChangeStart(next: Date) {
    onWhenLocalChange(utcToZonedInput(next, timeZone));
  }

  const noun = targetKind === "status" ? "status" : targetKind === "group" ? "group post" : "message";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h3 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-white">
            When should it go out?
          </h3>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-mute">
            {mode === "later"
              ? repeat.frequency === "none"
                ? "Pick a day and time."
                : "Pick the first send; it repeats after that."
              : accountConnected
                ? "Starts within a few seconds."
                : "Needs a connected number."}{" "}
            Times are in {timeZone.replace(/_/g, " ")} (now {currentLocalTime}).
          </p>
        </div>
        <div
          className="inline-flex w-full shrink-0 rounded-full border border-white/[0.07] bg-white/[0.03] p-1 sm:w-auto"
          role="group"
          aria-label="When to send"
        >
          <button
            type="button"
            onClick={() => onModeChange("later")}
            aria-pressed={mode === "later"}
            className={cn(
              "inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold transition sm:flex-none",
              mode === "later" ? "bg-white text-[#0e0e0e]" : "text-ink-mute hover:text-ink",
            )}
          >
            <CalendarClock className="size-4" /> Schedule
          </button>
          <button
            type="button"
            disabled={!accountConnected}
            onClick={() => onModeChange("now")}
            aria-pressed={mode === "now"}
            className={cn(
              "inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none",
              mode === "now" ? "bg-white text-[#0e0e0e]" : "text-ink-mute hover:text-ink",
            )}
          >
            <Zap className="size-4" /> Send now
          </button>
        </div>
      </div>

      {mode === "later" ? (
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {/* Mini calendar */}
            <div role="group" aria-label="Choose a date" className="min-w-0 border-t border-line-soft pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[14px] font-semibold text-ink">{monthLabel}</div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    disabled={prevMonthDisabled}
                    aria-label="Previous month"
                    className="flex size-8 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label="Next month"
                    className="flex size-8 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-ink"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11.5px] font-medium uppercase tracking-[0.04em] text-ink-mute">
                {WEEKDAY_HEADERS.map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {calendarDays.map((day, i) => {
                  if (!day) return <div key={`blank-${i}`} />;
                  const cellUtc = Date.UTC(calMonth.year, calMonth.month - 1, day);
                  const isPast = cellUtc < todayUtc;
                  const isToday = cellUtc === todayUtc;
                  const isSelected =
                    selectedDate?.year === calMonth.year &&
                    selectedDate?.month === calMonth.month &&
                    selectedDate?.day === day;
                  const isRepeatDay = markedDays.has(`${calMonth.year}-${calMonth.month}-${day}`);
                  return (
                    <button
                      key={`${calMonth.year}-${calMonth.month}-${day}`}
                      type="button"
                      disabled={isPast}
                      onClick={() => setWhenDate(calMonth.year, calMonth.month, day)}
                      aria-label={`${monthLabel} ${day}`}
                      aria-pressed={isSelected}
                      className={cn(
                        "relative flex h-9 flex-col items-center justify-center rounded-full text-[13.5px] transition",
                        isSelected
                          ? "bg-white font-semibold text-[#0e0e0e]"
                          : isPast
                            ? "cursor-not-allowed text-ink-mute/30"
                            : cn(
                                "text-ink-soft hover:bg-white/[0.08] hover:text-white",
                                isToday && "font-semibold text-white ring-1 ring-inset ring-white/25",
                              ),
                      )}
                    >
                      <span className="leading-none">{day}</span>
                      {isRepeatDay && !isPast ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute bottom-1 size-1 rounded-full",
                            isSelected ? "bg-[#0e0e0e]/60" : "bg-brand-bright",
                          )}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time + summary */}
            <div className="flex min-w-0 flex-col gap-3 border-t border-line-soft pt-3">
              <div>
                <label htmlFor="send-time" className="text-[12.5px] font-medium text-ink-mute">
                  First send time
                </label>
                <div className="mt-2 flex items-center gap-2">
                  <span className="inline-flex h-10 flex-1 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-3.5">
                    <Clock3 className="size-4 shrink-0 text-ink-mute" aria-hidden="true" />
                    <input
                      id="send-time"
                      type="time"
                      value={timeInputValue}
                      onChange={(e) => setWhenTime(e.target.value)}
                      className="h-8 w-full bg-transparent font-mono text-[14.5px] font-medium tabular text-white outline-none [color-scheme:dark]"
                    />
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUICK_TIMES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => applyQuickTime(q)}
                      className="h-8 rounded-full border border-white/[0.07] bg-white/[0.03] px-3 text-[12px] font-medium text-ink-soft transition hover:border-white/20 hover:bg-white/[0.07] hover:text-ink"
                    >
                      {quickTimeLabel(q)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-line-soft pt-3 text-[13px] leading-relaxed">
                <div className="text-ink-mute">{targetKind === "status" ? "Status goes live" : "First send"}</div>
                <div className="mt-0.5 font-semibold text-ink">
                  {whenUtc && whenInFuture ? formatScheduleTime(whenUtc.toISOString(), timeZone) : "Pick a future time"}
                </div>
                {repeat.frequency !== "none" && repeatDates.length > 1 ? (
                  <div className="mt-1 text-[12px] text-ink-mute">
                    {repeatDates.length} {repeatDates.length === 1 ? noun : `${noun}s`} in total
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <RepeatPicker
            settings={repeat}
            onChange={onRepeatChange}
            startDate={whenUtc}
            timeZone={timeZone}
            onChangeStart={handleChangeStart}
          />

          {!whenInFuture ? (
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-danger">
              <Info className="size-3.5 shrink-0" /> Choose a time in the future.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex items-start gap-2.5 border-t border-line-soft pt-4 text-[13px] leading-relaxed text-ink-soft">
          <Send className="mt-0.5 size-3.5 shrink-0 text-ink-mute" />
          <span>
            {targetKind === "status"
              ? `We'll publish this to your WhatsApp Status the moment you press Send now from ${accountLabel ?? "your number"}.`
              : `We'll queue this the moment you press Send now. It normally goes out within a few seconds, after any earlier posts in the queue for ${accountLabel ?? "this number"}.`}
          </span>
        </div>
      )}
    </div>
  );
}
