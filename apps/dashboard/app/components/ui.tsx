import * as React from "react";
import {
  Archive,
  Ban,
  Check,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleSlash,
  CircleX,
  Clock3,
  Copy,
  Inbox,
  Loader2,
  LoaderCircle,
  PauseCircle,
  QrCode,
  Sparkles,
  TriangleAlert,
  Unplug,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { statusTone, accountStatusLabel, scheduledStatusLabel, messageStatusLabel } from "@fastpace/shared";

/* ------------------------------------------------------------------ Button */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-soft" | "lime" | "light" | "link";
type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-white text-[#0e0e0e] hover:bg-white/90 active:bg-white/80",
  secondary: "bg-surface text-white border border-transparent hover:bg-surface-raised",
  ghost: "bg-transparent text-ink-soft hover:bg-white/[0.06] hover:text-white",
  danger: "bg-[#d94449] text-white hover:bg-[#c53a3f]",
  "danger-soft": "bg-danger-soft text-danger border border-danger/20 hover:bg-danger/20",
  lime: "bg-surface-raised text-white border border-transparent hover:bg-white/10",
  light: "bg-white text-[#0e0e0e] hover:bg-white/90",
  link: "bg-transparent text-ink-soft hover:text-white underline-offset-4 hover:underline px-0 h-auto",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-[13.5px] rounded-full gap-1.5",
  md: "h-10 px-4 text-[14px] rounded-full gap-2",
  lg: "h-12 px-6 text-[15px] rounded-full gap-2",
  icon: "h-10 w-10 rounded-full",
  "icon-sm": "h-9 w-9 rounded-full",
};

export function buttonClasses(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  const { variant = "primary", size = "md", className } = options;
  return cn(
    "inline-flex items-center justify-center font-semibold tracking-[-0.01em] whitespace-nowrap select-none transition-all duration-200 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70",
    variant !== "link" && buttonSizes[size],
    buttonVariants[variant],
    className,
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, className, children, disabled, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={buttonClasses({ variant, size, className })}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ Inputs */

export const inputClasses =
  "w-full rounded-full border border-line-soft bg-surface px-4 text-sm text-white placeholder:text-ink-mute/70 transition focus:border-line focus:bg-surface-raised focus:ring-2 focus:ring-white/10 focus:outline-none disabled:border-transparent disabled:bg-white/[0.03] disabled:text-ink-mute aria-invalid:border-danger/60 aria-invalid:ring-danger/15";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(inputClasses, "h-10 text-[14.5px]", className)} {...props} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn(inputClasses, "min-h-[120px] resize-y rounded-2xl px-4 py-3 leading-relaxed", className)}
        {...props}
      />
    );
  },
);

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  wrapperClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, wrapperClassName, children, ...props },
  ref,
) {
  return (
    <div className={cn("relative", wrapperClassName)}>
      <select
        ref={ref}
        className={cn(inputClasses, "h-10 cursor-pointer appearance-none pr-10 text-[14.5px] [&>option]:bg-[#141414] [&>option]:text-white [&>optgroup]:bg-[#141414] [&>optgroup]:text-ink-mute", className)}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-ink-mute"
        aria-hidden
      />
    </div>
  );
});

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  optional,
  children,
  className,
  action,
}: {
  label?: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  optional?: boolean;
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={htmlFor} className="text-[15px] font-medium text-ink">
            {label}
            {required ? <span className="ml-0.5 text-ink-soft">*</span> : null}
            {optional ? <span className="ml-1.5 font-normal text-ink-mute">optional</span> : null}
          </label>
          {action}
        </div>
      ) : null}
      {children}
      {error ? (
        <p className="text-[14.5px] font-medium text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[14.5px] leading-relaxed text-ink-mute">{hint}</p>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[24px] w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:opacity-50",
        checked ? "border-brand bg-brand" : "border-white/15 bg-white/10",
      )}
    >
      <span
        className={cn(
          "inline-block size-4.5 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[21px]" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}

/* -------------------------------------------------------------------- Card */

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { children: React.ReactNode }) {
  return (
    <div className={cn("rounded-2xl border border-white/[0.05] bg-surface shadow-card", className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 px-5 pt-5 pb-4 sm:px-6", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-white">{title}</h2>
        {description ? <p className="mt-0.5 text-[15px] leading-relaxed text-ink-mute">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ----------------------------------------------------------- Status + Tag */

export type BadgeTone = "green" | "amber" | "red" | "blue" | "slate" | "brand" | "pink";

const toneText: Record<BadgeTone, string> = {
  green: "text-lime",
  amber: "text-warn",
  red: "text-danger",
  blue: "text-info",
  slate: "text-ink-mute",
  brand: "text-brand-bright",
  pink: "text-pink",
};

const toneGlyph: Record<BadgeTone, LucideIcon> = {
  green: CircleCheck,
  amber: Clock3,
  red: CircleX,
  blue: Inbox,
  slate: CircleDashed,
  brand: Sparkles,
  pink: Zap,
};

/**
 * State readout: a state glyph carries the tone, followed by plain text.
 * No pill, no tinted fill, no border — shape and colour both identify the state.
 */
export function Status({
  tone = "slate",
  icon: Icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) {
  const Glyph = Icon ?? toneGlyph[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[13.5px] font-medium leading-none tracking-[0.005em] text-ink-soft",
        className,
      )}
    >
      <Glyph className={cn("size-[15px] shrink-0", toneText[tone])} strokeWidth={2.1} aria-hidden />
      {children}
    </span>
  );
}

/** Metadata label (roles, plan markers, direction): a squared spec tag, not a pill. */
export function Badge({
  tone = "slate",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[5px] border border-white/[0.14] px-1.5 py-[3px] text-[12.5px] font-medium leading-none tracking-[0.005em] whitespace-nowrap",
        toneText[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const statusGlyphs: Record<string, LucideIcon> = {
  connected: CircleCheck,
  sent: Check,
  delivered: CheckCheck,
  read: CheckCheck,
  received: Inbox,
  pairing: QrCode,
  scheduled: Clock3,
  pending: Clock3,
  processing: LoaderCircle,
  sending: LoaderCircle,
  paused: PauseCircle,
  unpaired: CircleDashed,
  disconnected: Unplug,
  archived: Archive,
  canceled: CircleSlash,
  failed: CircleX,
  error: CircleAlert,
  connect_failure: CircleAlert,
  logged_out: CircleAlert,
  stream_replaced: CircleAlert,
  temp_banned: Ban,
  client_outdated: TriangleAlert,
  unknown: CircleHelp,
};

export function StatusBadge({
  status,
  kind,
  className,
}: {
  status: string;
  kind: "account" | "scheduled" | "message";
  className?: string;
}) {
  const tone = statusTone(status);
  const label =
    kind === "account"
      ? accountStatusLabel(status)
      : kind === "scheduled"
        ? scheduledStatusLabel(status)
        : messageStatusLabel(status);
  return (
    <Status tone={tone} icon={statusGlyphs[status]} className={className}>
      {label}
    </Status>
  );
}

/* ----------------------------------------------------------------- Spinner */

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-5 animate-spin text-brand-bright", className)} aria-hidden />;
}

export function LoadingBlock({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 py-16 text-sm text-ink-mute", className)}>
      <Spinner />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} aria-hidden />;
}

/* --------------------------------------------------------------- EmptyState */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon ? <div className="mb-4 text-ink-mute [&>svg]:size-6">{icon}</div> : null}
      <h3 className="font-display text-[15.5px] font-semibold text-white">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-[15px] leading-relaxed text-ink-mute">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------- Modal */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  const widths = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl" };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="presentation">
      <div className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-pop animate-pop-in sm:rounded-2xl",
          widths[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-soft px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-[19px] font-semibold tracking-[-0.015em] text-white">{title}</h2>
            {description ? <p className="mt-1 text-[15px] leading-relaxed text-ink-mute">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 rounded-full p-1.5 text-ink-mute transition hover:bg-white/10 hover:text-white"
          >
            <X className="size-4.5" />
          </button>
        </div>
        {children ? <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div> : null}
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-line-soft bg-paper-deep px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6 sm:pb-3.5 [&>*]:w-full sm:[&>*]:w-auto">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={() => void onConfirm()}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}

/* --------------------------------------------------------------- CopyButton */

export function CopyButton({
  value,
  label = "Copy",
  className,
  variant = "secondary",
  size = "sm",
}: {
  value: string;
  label?: string;
  className?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [copied, setCopied] = React.useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button type="button" onClick={() => void copy()} className={buttonClasses({ variant, size, className })}>
      {copied ? <Check className="size-3.5 text-lime" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : label}
    </button>
  );
}

/* ------------------------------------------------------------- PageHeader */

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="font-display text-[32px] font-bold leading-[1.12] tracking-[-0.035em] text-white sm:text-[36px]">
          {title}
        </h1>
        {description ? <p className="mt-1.5 max-w-2xl text-[16px] leading-relaxed text-ink-soft">{description}</p> : null}
      </div>
      {actions ? <div className="flex w-full shrink-0 flex-wrap items-center gap-2 max-sm:[&>*]:flex-1 sm:w-auto">{actions}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------ Alert banner */

export function Alert({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: "info" | "warn" | "danger" | "success";
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const tones = {
    info: "border-info/30 bg-info-soft text-[#c7d2fe]",
    warn: "border-warn/30 bg-warn-soft text-[#fde68a]",
    danger: "border-danger/30 bg-danger-soft text-[#fecaca]",
    success: "border-[#10b981]/30 bg-[#10b981]/14 text-[#a7f3d0]",
  } as const;
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl border px-4 py-3.5 text-[15px] leading-relaxed sm:flex-row sm:items-center sm:justify-between",
        tones[tone],
        className,
      )}
    >
      <div className="min-w-0">
        {title ? <div className="font-semibold text-white">{title}</div> : null}
        {children ? <div className={cn(title && "mt-0.5", "opacity-90")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Avatar */

export function Avatar({ name, size = "md" }: { name: string | null | undefined; size?: "sm" | "md" }) {
  const label = (name || "?").trim().slice(0, 1).toUpperCase() || "?";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-white/10 font-bold text-ink-soft",
        size === "sm" ? "size-7 text-[13px]" : "size-9 text-[15px]",
      )}
      aria-hidden
    >
      {label}
    </span>
  );
}
