import { useIsMobile } from "@/hooks/use-mobile";
import type { ComponentProps, ReactNode } from "react";
import { Select, SelectItem, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";

// Radix reserves the empty string for clearing a selection. API filters use it for "all".
export const ALL = "__all__";
export function Choice({
  children,
  value,
  onValueChange,
  "aria-label": label,
  ...props
}: Omit<ComponentProps<typeof Select>, "value"> & { value?: number | string; "aria-label"?: string }) {
  return (
    <Select
      {...props}
      value={value === undefined ? undefined : value === "" ? ALL : String(value)}
      onValueChange={(v) => onValueChange?.(v === ALL ? "" : v)}
    >
      <SelectTrigger aria-label={label} className="min-w-0 max-w-full gap-3">
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        className="max-h-[min(20rem,var(--radix-select-content-available-height))]"
      >
        {children}
      </SelectContent>
    </Select>
  );
}

export function Segments<T extends string>({
  label,
  value,
  change,
  options,
}: {
  label: string;
  value: T;
  change: (next: T) => void;
  options: readonly (readonly [T, ReactNode])[];
}) {
  const mobile = useIsMobile();
  if (mobile && options.length > 3)
    return (
      <Choice value={value} aria-label={label} onValueChange={(v) => change(v as T)}>
        {options.map(([key, text]) => (
          <SelectItem key={key} value={key}>
            {text}
          </SelectItem>
        ))}
      </Choice>
    );
  return (
    <Tabs value={value} onValueChange={(v) => change(v as T)} className="min-w-0 max-w-full">
      <TabsList
        aria-label={label}
        className="max-w-full flex-wrap group-data-[orientation=horizontal]/tabs:h-auto"
      >
        {options.map(([key, text]) => (
          <TabsTrigger key={key} value={key} className="min-h-8 px-3 text-[13px]">
            {text}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function Usage({ used, limit, label }: { used: number; limit?: number | null; label: string }) {
  return (
    <Progress
      className="my-2.5 h-1.5"
      aria-label={label}
      value={limit ? Math.min(100, Math.max(0, (100 * used) / limit)) : 0}
    />
  );
}
