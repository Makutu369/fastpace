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
import { Button } from "~/components/shadcn/button";
import { Input } from "~/components/shadcn/input";
import { Tabs, TabsList, TabsTrigger } from "~/components/shadcn/tabs";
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
        <Tabs
          value={mode}
          onValueChange={(value) => onModeChange(value as "later" | "now")}
          className="w-full shrink-0 gap-0 sm:w-auto"
        >
          <TabsList
            aria-label="When to send"
            className="inline-flex h-11 w-full items-center justify-center rounded-full border border-white/[0.07] bg-white/[0.03] p-1 sm:w-auto"
          >
            <TabsTrigger
              value="later"
              className="min-w-0 flex-1 gap-2 rounded-full px-4 text-[13.5px] font-semibold text-ink-mute data-[state=active]:bg-white data-[state=active]:text-[#0e0e0e] data-[state=active]:shadow-none sm:flex-none dark:text-ink-mute dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-white dark:data-[state=active]:text-[#0e0e0e]"
            >
              <CalendarClock className="size-4" /> Schedule
            </TabsTrigger>
            <TabsTrigger
              value="now"
              disabled={!accountConnected}
              className="min-w-0 flex-1 gap-2 rounded-full px-4 text-[13.5px] font-semibold text-ink-mute data-[state=active]:bg-white data-[state=active]:text-[#0e0e0e] data-[state=active]:shadow-none sm:flex-none dark:text-ink-mute dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-white dark:data-[state=active]:text-[#0e0e0e]"
            >
              <Zap className="size-4" /> Send now
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {mode === "later" ? (
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {/* Mini calendar */}
            <div role="group" aria-label="Choose a date" className="min-w-0 border-t border-line-soft pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[14px] font-semibold text-ink">{monthLabel}</div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => shiftMonth(-1)}
                    disabled={prevMonthDisabled}
                    aria-label="Previous month"
                    className="rounded-full text-ink-mute"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => shiftMonth(1)}
                    aria-label="Next month"
                    className="rounded-full text-ink-mute"
                  >
                    <ChevronRight className="size-4" />
                  </Button>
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
                    <Button
                      key={`${calMonth.year}-${calMonth.month}-${day}`}
                      type="button"
                      variant={isSelected ? "default" : "ghost"}
                      size="icon-sm"
                      disabled={isPast}
                      onClick={() => setWhenDate(calMonth.year, calMonth.month, day)}
                      aria-label={`${monthLabel} ${day}`}
                      aria-pressed={isSelected}
                      className={cn(
                        "relative size-9 flex-col gap-0 rounded-full text-[13.5px]",
                        isSelected
                          ? "font-semibold"
                          : isPast
                            ? "text-ink-mute/30"
                            : cn("text-ink-soft", isToday && "font-semibold text-white ring-1 ring-white/25 ring-inset"),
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
                    </Button>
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
                <div className="relative mt-2">
                  <Clock3
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-mute"
                    aria-hidden="true"
                  />
                  <Input
                    id="send-time"
                    type="time"
                    value={timeInputValue}
                    onChange={(e) => setWhenTime(e.target.value)}
                    className="h-10 pl-10 font-mono text-[14.5px] font-medium tabular [color-scheme:dark]"
                  />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUICK_TIMES.map((q) => (
                    <Button
                      key={q}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => applyQuickTime(q)}
                      className="h-8 rounded-full px-3 text-[12px] font-medium"
                    >
                      {quickTimeLabel(q)}
                    </Button>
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
