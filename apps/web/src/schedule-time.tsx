import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { FieldSet, FieldLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { utcToZonedInput } from "./data";

export function ScheduleTime({
  value,
  onChange,
  zone,
}: {
  value: string;
  onChange: (value: string) => void;
  zone: string;
}) {
  const [open, setOpen] = useState(false);
  // Keep the workspace's wall clock intact. Only the submit handler converts it to UTC.
  const [day, time] = value.split("T");
  const date = parseISO(day);
  const today = parseISO(utcToZonedInput(new Date(), zone).split("T")[0]);
  return (
    <FieldSet className="min-w-0 gap-0">
      <FieldLegend className="mb-2 text-[13px]">Date and time · {zone}</FieldLegend>
      <div className="flex flex-wrap gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" className="flex-1 justify-start font-normal">
              <CalendarDays /> {format(date, "MMM d, yyyy")}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-auto max-h-(--radix-popover-content-available-height) overflow-y-auto p-0"
          >
            <Calendar
              mode="single"
              required
              autoFocus
              today={today}
              selected={date}
              defaultMonth={date}
              onSelect={(next) => {
                onChange(format(next, "yyyy-MM-dd") + "T" + time);
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <Input
          type="time"
          aria-label="Send time"
          className="w-auto flex-1"
          value={time}
          onChange={(e) => onChange(day + "T" + e.target.value)}
        />
      </div>
    </FieldSet>
  );
}
