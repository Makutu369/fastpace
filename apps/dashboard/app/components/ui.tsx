import * as React from "react";
import {
  Archive,
  Ban,
  Check,
  CheckCheck,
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

import { Button as ShadcnButton, buttonVariants } from "./shadcn/button";
import { Input as ShadcnInput } from "./shadcn/input";
import { Textarea as ShadcnTextarea } from "./shadcn/textarea";
import { Label } from "./shadcn/label";
import { Switch as ShadcnSwitch } from "./shadcn/switch";
import { Card as ShadcnCard, CardDescription, CardHeader as ShadcnCardHeader, CardTitle } from "./shadcn/card";
import { Badge as ShadcnBadge } from "./shadcn/badge";
import { Alert as ShadcnAlert, AlertDescription, AlertTitle } from "./shadcn/alert";
import { Avatar as ShadcnAvatar, AvatarFallback } from "./shadcn/avatar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./shadcn/dialog";
import { Skeleton as ShadcnSkeleton } from "./shadcn/skeleton";

/* ------------------------------------------------------------------ Button */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-soft" | "lime" | "light" | "link";
type ButtonSize = "sm" | "md" | "lg" | "icon" | "icon-sm";

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-[13.5px] rounded-full gap-1.5",
  md: "h-10 px-4 text-[14px] rounded-full gap-2",
  lg: "h-12 px-6 text-[15px] rounded-full gap-2",
  icon: "h-10 w-10 rounded-full",
  "icon-sm": "h-9 w-9 rounded-full",
};

const buttonVariantOverrides: Partial<Record<ButtonVariant, string>> = {
  secondary: "border border-transparent bg-surface hover:bg-surface-raised",
  ghost: "hover:bg-white/[0.06]",
  danger: "bg-[#d94449] hover:bg-[#c53a3f]",
  "danger-soft": "border border-danger/20 bg-danger-soft hover:bg-danger/20",
  lime: "border border-transparent bg-surface-raised hover:bg-white/10",
  light: "hover:bg-white/90",
  link: "h-auto px-0 text-ink-soft underline-offset-4 hover:text-white hover:underline",
};

function legacyButtonExtras(variant: ButtonVariant, size: ButtonSize) {
  return cn(
    "rounded-full font-semibold tracking-[-0.01em] whitespace-nowrap select-none transition-all duration-200 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70",
    variant !== "link" && buttonSizes[size],
    buttonVariantOverrides[variant],
  );
}

export function buttonClasses(options: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  const { variant = "primary", size = "md", className } = options;
  return cn(buttonVariants({ variant, size }), legacyButtonExtras(variant, size), className);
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
    <ShadcnButton
      ref={ref}
      type={type}
      variant={variant}
      size={size}
      disabled={disabled || loading}
      className={cn(legacyButtonExtras(variant, size), className)}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </ShadcnButton>
  );
});

/* ------------------------------------------------------------------ Inputs */

export const inputClasses =
  "w-full rounded-full border border-line-soft bg-surface px-4 text-sm text-white placeholder:text-ink-mute/70 transition focus:border-line focus:bg-surface-raised focus:ring-2 focus:ring-white/10 focus:outline-none disabled:border-transparent disabled:bg-white/[0.03] disabled:text-ink-mute aria-invalid:border-danger/60 aria-invalid:ring-danger/15";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <ShadcnInput ref={ref} className={cn(inputClasses, "h-10 text-[14.5px]", className)} {...props} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <ShadcnTextarea
        ref={ref}
        className={cn(inputClasses, "min-h-[120px] resize-y rounded-2xl px-4 py-3 leading-relaxed", className)}
        {...props}
      />
    );
  },
);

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
          <Label htmlFor={htmlFor} className="text-[15px] font-medium text-ink">
            {label}
            {required ? <span className="ml-0.5 text-ink-soft">*</span> : null}
            {optional ? <span className="ml-1.5 font-normal text-ink-mute">optional</span> : null}
          </Label>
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
    <ShadcnSwitch
      id={id}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      aria-label={label}
      className="h-6 w-11 data-[state=checked]:bg-white data-[state=unchecked]:bg-white/10 [&>span]:data-[state=checked]:bg-[#0e0e0e]"
    />
  );
}

/* -------------------------------------------------------------------- Card */

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { children: React.ReactNode }) {
  return (
    <ShadcnCard
      className={cn("gap-0 rounded-2xl border-white/[0.05] bg-surface py-0 shadow-card", className)}
      {...props}
    >
      {children}
    </ShadcnCard>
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
    <ShadcnCardHeader
      className={cn("flex flex-row items-start justify-between gap-4 px-5 pt-5 pb-4 sm:px-6", className)}
    >
      <div className="min-w-0">
        <CardTitle className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-white">{title}</CardTitle>
        {description ? (
          <CardDescription className="mt-0.5 text-[15px] leading-relaxed text-ink-mute">{description}</CardDescription>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </ShadcnCardHeader>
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
    <ShadcnBadge
      variant="outline"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[5px] border border-white/[0.14] px-1.5 py-[3px] text-[12.5px] font-medium leading-none tracking-[0.005em] whitespace-nowrap",
        toneText[tone],
        className,
      )}
    >
      {children}
    </ShadcnBadge>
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
  return <ShadcnSkeleton className={cn("skeleton rounded-xl", className)} aria-hidden />;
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
  const widths = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl" };
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-2xl border-white/[0.06] bg-surface p-0 text-white shadow-pop",
          widths[size],
        )}
      >
        <DialogHeader className="flex flex-row items-start justify-between gap-4 border-b border-line-soft px-5 py-4 text-left sm:px-6">
          <div className="min-w-0">
            <DialogTitle className="font-display text-[19px] font-semibold tracking-[-0.015em] text-white">
              {title}
            </DialogTitle>
            {description ? (
              <DialogDescription className="mt-1 text-[15px] leading-relaxed text-ink-mute">
                {description}
              </DialogDescription>
            ) : null}
          </div>
          <DialogClose asChild>
            <ShadcnButton
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close"
              className="-mr-1 -mt-1 size-8 rounded-full text-ink-mute hover:bg-white/10 hover:text-white"
            >
              <X className="size-4.5" />
            </ShadcnButton>
          </DialogClose>
        </DialogHeader>
        {children ? <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div> : null}
        {footer ? (
          <DialogFooter className="flex flex-col-reverse gap-2 border-t border-line-soft bg-paper-deep px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6 sm:pb-3.5 [&>*]:w-full sm:[&>*]:w-auto">
            {footer}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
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
    <Button type="button" variant={variant} size={size} className={className} onClick={() => void copy()}>
      {copied ? <Check className="size-3.5 text-lime" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : label}
    </Button>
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
  return (
    <ShadcnAlert
      variant={tone}
      className={cn(
        "flex flex-col gap-2 rounded-2xl px-4 py-3.5 text-[15px] leading-relaxed sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        {title ? <AlertTitle className="col-start-auto font-semibold text-white">{title}</AlertTitle> : null}
        {children ? (
          <AlertDescription className={cn("col-start-auto text-[15px] text-current", title && "mt-0.5", "opacity-90")}>
            {children}
          </AlertDescription>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </ShadcnAlert>
  );
}

/* ------------------------------------------------------------------ Avatar */

export function Avatar({ name, size = "md" }: { name: string | null | undefined; size?: "sm" | "md" }) {
  const label = (name || "?").trim().slice(0, 1).toUpperCase() || "?";
  return (
    <ShadcnAvatar
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-white/10 font-bold text-ink-soft",
        size === "sm" ? "size-7 text-[13px]" : "size-9 text-[15px]",
      )}
      aria-hidden
    >
      <AvatarFallback className="bg-white/10 font-bold text-ink-soft" aria-hidden>
        {label}
      </AvatarFallback>
    </ShadcnAvatar>
  );
}
