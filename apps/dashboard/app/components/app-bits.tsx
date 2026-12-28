import * as React from "react";
import { AlertTriangle, FileText, Image as ImageIcon, Mic, RefreshCw, Video } from "lucide-react";
import { cn, formatBytes } from "~/lib/utils";
import { Button, Card } from "./ui";

export function LoadError({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <Card className={cn("p-8 text-center", className)}>
      <div className="mx-auto flex size-10 items-center justify-center rounded-lg border border-danger/15 bg-danger-soft text-danger">
        <AlertTriangle className="size-4.5" />
      </div>
      <p className="mt-3 text-[14px] font-medium text-ink">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="size-3.5" /> Try again
        </Button>
      ) : null}
    </Card>
  );
}

export function MediaKindIcon({ kind, className }: { kind: string | null | undefined; className?: string }) {
  const cls = cn("size-4", className);
  switch ((kind || "").toLowerCase()) {
    case "image":
      return <ImageIcon className={cls} />;
    case "video":
      return <Video className={cls} />;
    case "audio":
      return <Mic className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export function MediaChip({
  filename,
  kind,
  size,
  className,
}: {
  filename?: string | null;
  kind?: string | null;
  size?: number | null;
  className?: string;
}) {
  if (!filename && !kind) return null;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-paper px-2 py-1 text-[11.5px] font-medium text-ink-soft",
        className,
      )}
    >
      <MediaKindIcon kind={kind} className="size-3.5 shrink-0" />
      <span className="truncate">{filename || kind || "Attachment"}</span>
      {size ? <span className="shrink-0 text-ink-mute">· {formatBytes(size)}</span> : null}
    </span>
  );
}

export function UsageMeter({
  used,
  limit,
  className,
  showLabel = true,
}: {
  used: number;
  limit: number;
  className?: string;
  showLabel?: boolean;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const bar = pct >= 90 ? "bg-danger" : pct >= 75 ? "bg-sun" : "bg-brand";
  return (
    <div className={className}>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className={cn("h-full rounded-full transition-all", bar)} style={{ width: `${Math.max(pct, used > 0 ? 3 : 0)}%` }} />
      </div>
      {showLabel ? (
        <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] tabular text-ink-mute">
          <span>{pct}% used</span>
          <span>
            {used.toLocaleString()} / {limit.toLocaleString()}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function DetailRow({
  label,
  children,
  mono,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line-soft py-2.5 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <dt className="shrink-0 font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-mute">{label}</dt>
      <dd className={cn("min-w-0 break-words text-[13px] text-ink sm:text-right", mono && "font-mono text-[12px]")}>
        {children}
      </dd>
    </div>
  );
}
