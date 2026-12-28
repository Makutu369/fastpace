import * as React from "react";
import { Link } from "react-router";
import { Check, CheckCheck, Clock3, Eye, EyeOff, Smartphone } from "lucide-react";
import { Logo } from "./Logo";
import { cn } from "~/lib/utils";
import { inputClasses } from "./ui";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  side = "default",
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  side?: "default" | "plain";
}) {
  return (
    <div className="flex min-h-screen bg-paper">
      {/* Form side */}
      <div className="flex w-full flex-col px-5 py-6 sm:px-10 lg:w-[54%] lg:px-16">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            aria-label="Fastpace home"
            className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <Logo />
          </Link>
          <Link to="/" className="text-[13px] font-medium text-ink-mute transition hover:text-ink">
            ← Back to website
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[380px]">
            <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.04em] text-ink">{title}</h1>
            {subtitle ? <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-soft">{subtitle}</p> : null}
            <div className="mt-8">{children}</div>
            {footer ? <div className="mt-7 text-center text-[13.5px] text-ink-soft">{footer}</div> : null}
          </div>
        </div>
        <p className="text-center text-[12px] text-ink-mute lg:text-left">
          © {new Date().getFullYear()} Fastpace · Made for WhatsApp-first businesses
        </p>
      </div>

      {/* Brand side */}
      <div className="relative hidden overflow-hidden bg-ink text-white lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:px-14 lg:py-14 xl:px-16">
        <div className="bg-grid-dark pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-brand/20 to-transparent" />

        <div className="relative flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-white/45">
          <Smartphone className="size-3.5" /> WhatsApp scheduling
        </div>

        {side === "default" ? (
          <div className="relative">
            <h2 className="max-w-md text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.04em] xl:text-[42px]">
              Write it now. Send it when the time is right.
            </h2>
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/60">
              Fastpace keeps your WhatsApp messages, reminders and receipts moving on time — without you pinned to your phone.
            </p>
            <ul className="mt-8 space-y-3 text-[14px] text-white/85">
              {[
                "Link your own WhatsApp number by scanning a QR code",
                "Human-paced sends with automatic opt-out handling",
                "Free plan with 50 messages every month",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-[#7ee2b8]" strokeWidth={2.6} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div />
        )}

        <div className="relative rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between text-[11px] text-white/45">
            <span className="font-mono uppercase tracking-[0.06em]">Queue · Today</span>
            <span className="inline-flex items-center gap-1.5 text-[#7ee2b8]">
              <span className="size-1.5 rounded-full bg-[#7ee2b8]" /> Number connected
            </span>
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-3 rounded-lg border border-white/8 bg-white/[0.04] px-3 py-2.5">
              <span className="flex size-7 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-white">
                AO
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">Ada O. · order ready for pickup</div>
                <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-white/40">
                  <Clock3 className="size-3" /> 11:30 AM
                </div>
              </div>
              <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-white/60">Scheduled</span>
            </div>
            <div className="flex items-center gap-3 rounded-lg px-3 py-2 opacity-60">
              <span className="flex size-7 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-white">
                TB
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">Tunde B. · receipt.pdf</div>
                <div className="mt-0.5 font-mono text-[10px] text-white/40">Sent 9:00 AM</div>
              </div>
              <CheckCheck className="size-4 text-[#7ee2b8]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const PasswordInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function PasswordInput({ className, ...props }, ref) {
    const [visible, setVisible] = React.useState(false);
    return (
      <div className="relative">
        <input ref={ref} type={visible ? "text" : "password"} className={cn(inputClasses, "h-10 pr-11", className)} {...props} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-mute transition hover:bg-paper-deep hover:text-ink"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    );
  },
);

export function sanitizeRedirect(raw: string | null, fallback = "/app"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/api/")) return fallback;
  return raw;
}
