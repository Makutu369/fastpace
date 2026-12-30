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
  primary: "bg-brand text-white shadow-sm hover:bg-brand-deep active:bg-brand-deep",
  secondary: "border border-line bg-surface text-ink shadow-xs hover:border-brand-bright/40 hover:bg-brand-soft/60",
  ghost: "bg-transparent text-ink-soft hover:bg-ink/[0.06] hover:text-ink",
  danger: "bg-danger-deep text-white hover:bg-[#962039]",
  "danger-soft": "bg-danger-soft text-danger border border-danger/20 hover:bg-danger/20",
  lime: "bg-brand-soft text-brand-bright hover:bg-brand-bright/20",
  light: "bg-white text-[#073a30] hover:bg-[#e4fff3]",
  link: "bg-transparent text-brand-bright underline-offset-4 hover:underline px-0 h-auto",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-[13px] rounded-lg gap-1.5",
  md: "h-10 px-4 text-sm rounded-[10px] gap-2",
  lg: "h-12 px-5 text-[15px] rounded-xl gap-2",
  icon: "size-10 rounded-xl",
  "icon-sm": "size-9 rounded-lg",
};

export function buttonClasses(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  const { variant = "primary", size = "md", className } = options;
  return cn(
    "inline-flex items-center justify-center font-semibold tracking-[-0.01em] whitespace-nowrap select-none transition-all duration-200 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-bright",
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
  "w-full min-w-0 rounded-[10px] border border-line bg-surface px-3.5 text-sm text-ink shadow-xs placeholder:text-ink-mute transition focus:border-brand-bright focus:ring-3 focus:ring-brand-bright/15 focus:outline-none disabled:bg-paper-deep disabled:text-ink-mute aria-invalid:border-danger aria-invalid:ring-danger/15";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(inputClasses, "h-10 text-sm", className)} {...props} />;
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
    <div className={cn("relative min-w-0", wrapperClassName)}>
      <select
        ref={ref}
        className={cn(inputClasses, "h-10 cursor-pointer appearance-none pr-10 text-sm [&>option]:bg-surface [&>option]:text-ink [&>optgroup]:bg-surface [&>optgroup]:text-ink-mute", className)}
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
    <div className={cn("min-w-0 space-y-1.5", className)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
            {label}
            {required ? <span className="ml-0.5 text-ink-soft">*</span> : null}
            {optional ? <span className="ml-1.5 font-normal text-ink-mute">optional</span> : null}
          </label>
          {action}
        </div>
      ) : null}
      {children}
      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm leading-relaxed text-ink-mute">{hint}</p>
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
        "relative inline-flex h-[24px] w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/70 disabled:opacity-50",
        checked ? "border-brand bg-brand" : "border-ink/15 bg-ink/35",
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
    <div className={cn("rounded-2xl border border-line-soft bg-surface shadow-card", className)} {...props}>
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
    <div className={cn("flex flex-wrap items-center justify-between gap-3 px-4 pt-5 pb-4 sm:px-5", className)}>
      <div className="min-w-0 flex-auto basis-40">
        <h2 className="font-display text-base font-semibold tracking-[-0.015em] text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-sm leading-relaxed text-ink-mute">{description}</p> : null}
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

const toneBackground: Record<BadgeTone, string> = {
  green: "bg-lime/10",
  amber: "bg-warn-soft",
  red: "bg-danger-soft",
  blue: "bg-info-soft",
  slate: "bg-ink/[0.06]",
  brand: "bg-brand-soft",
  pink: "bg-pink-soft",
};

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
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium leading-tight",
        toneText[tone],
        toneBackground[tone],
        className,
      )}
    >
      <Glyph className={cn("size-3.5 shrink-0", toneText[tone])} strokeWidth={2.1} aria-hidden />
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
        "inline-flex items-center gap-1.5 rounded-[5px] border border-ink/[0.14] px-1.5 py-[3px] text-[12.5px] font-medium leading-none tracking-[0.005em] whitespace-nowrap",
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
      {icon ? <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-bright [&>svg]:size-6">{icon}</div> : null}
      <h3 className="font-display text-[15px] font-semibold text-ink">{title}</h3>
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
  const dialog = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  React.useEffect(() => {
    const el = dialog.current;
    if (!el || !open) return;
    el.showModal();
    return () => el.close();
  }, [open]);

  if (!open) return null;
  const widths = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl" };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={cn(
        "m-auto mb-0 w-full max-w-full overflow-visible rounded-t-2xl bg-transparent shadow-pop sm:mb-auto sm:rounded-2xl",
        widths[size],
      )}
    >
      <div className="flex max-h-[92dvh] animate-pop-in flex-col overflow-hidden rounded-[inherit] border border-line-soft bg-surface">
        <div className="flex items-start justify-between gap-4 border-b border-line-soft px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-[19px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
            {description ? <p className="mt-1 text-[15px] leading-relaxed text-ink-mute">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 rounded-full p-1.5 text-ink-mute transition hover:bg-ink/10 hover:text-ink"
          >
            <X className="size-4.5" />
          </button>
        </div>
        {children ? <div className="overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div> : null}
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-line-soft bg-paper-deep px-5 py-3.5 sm:flex-row sm:justify-end sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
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
    <div className={cn("flex flex-wrap items-center justify-between gap-x-5 gap-y-4", className)}>
      <div className="min-w-0 basis-60 grow">
        <h1 className="font-display text-[27px] font-semibold leading-tight tracking-[-0.04em] text-ink sm:text-[32px]">
          {title}
        </h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-mute">{description}</p> : null}
      </div>
      {actions ? <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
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
    info: "border-info/30 bg-info-soft text-info",
    warn: "border-warn/30 bg-warn-soft text-warn",
    danger: "border-danger/30 bg-danger-soft text-danger",
    success: "border-[#10b981]/30 bg-[#10b981]/14 text-lime",
  } as const;
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border px-4 py-3.5 text-sm leading-relaxed sm:flex-row sm:items-center sm:justify-between",
        tones[tone],
        className,
      )}
    >
      <div className="min-w-0">
        {title ? <div className="font-semibold text-ink">{title}</div> : null}
        {children ? <div className={cn(title && "mt-0.5", "break-words")}>{children}</div> : null}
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
        "inline-flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand-bright",
        size === "sm" ? "size-7 text-[13px]" : "size-9 text-[15px]",
      )}
      aria-hidden
    >
      {label}
    </span>
  );
}
