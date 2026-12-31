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
      <AlertTriangle className="mx-auto size-6 text-danger" />
      <p className="mt-3 text-[16px] font-medium text-white">{message}</p>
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
        "inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/10 bg-paper-deep px-2.5 py-1 text-[13.5px] font-medium text-ink-soft",
        className,
      )}
    >
      <MediaKindIcon kind={kind} className="size-3.5 shrink-0 text-ink-mute" />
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
  limit: number | null;
  className?: string;
  showLabel?: boolean;
}) {
  if (limit == null) {
    return showLabel ? (
      <div className={cn("flex items-center justify-between font-mono text-[12.5px] tabular text-ink-mute", className)}>
        <span>Unlimited</span>
        <span>{used.toLocaleString()} used</span>
      </div>
    ) : null;
  }
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const bar =
    pct >= 90
      ? "bg-[#d96b6b]"
      : pct >= 75
        ? "bg-[#c9a96e]"
        : "bg-white/80";
  return (
    <div className={className}>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={cn("h-full rounded-full transition-all", bar)}
          style={{ width: `${Math.max(pct, used > 0 ? 3 : 0)}%` }}
        />
      </div>
      {showLabel ? (
        <div className="mt-1.5 flex items-center justify-between font-mono text-[12.5px] tabular text-ink-mute">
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
      <dt className="shrink-0 text-[13.5px] font-medium text-ink-mute">{label}</dt>
      <dd className={cn("min-w-0 break-words text-[15px] text-white sm:text-right", mono && "font-mono text-[14px] text-ink-soft")}>
        {children}
      </dd>
    </div>
  );
}
