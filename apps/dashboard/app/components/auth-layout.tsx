import * as React from "react";
import { Link } from "react-router";
import { Check, CheckCheck, CircleCheck, Clock3, Eye, EyeOff, Smartphone } from "lucide-react";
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
    <div className="flex min-h-dvh bg-paper text-white">
      {/* Form side */}
      <div className="flex w-full flex-col px-4 py-5 sm:px-10 sm:py-6 lg:w-[54%] lg:px-16">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            aria-label="PaceSend home"
            className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
          >
            <Logo />
          </Link>
          <Link to="/" className="rounded-full px-2.5 py-1.5 text-[14px] font-medium text-ink-mute transition hover:bg-white/[0.06] hover:text-white sm:px-3.5 sm:text-[15px]">
            ← <span className="sm:hidden">Back</span>
            <span className="hidden sm:inline">Back to website</span>
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-8 sm:py-10">
          <div className="w-full max-w-[440px]">
            <h1 className="font-display text-[31px] font-extrabold leading-[1.08] tracking-[-0.035em] text-white sm:text-[38px]">{title}</h1>
            {subtitle ? <p className="mt-2.5 text-[16.5px] leading-relaxed text-ink-soft">{subtitle}</p> : null}
            <div className="mt-8">{children}</div>
            {footer ? <div className="mt-7 text-center text-[15.5px] text-ink-soft">{footer}</div> : null}
          </div>
        </div>
        <p className="text-center text-[14px] text-ink-mute lg:text-left">
          © {new Date().getFullYear()} PaceSend · Made for WhatsApp-first businesses
        </p>
      </div>

      {/* Postiz solid electric purple brand panel */}
      <div className="relative hidden overflow-hidden bg-brand text-white lg:flex lg:w-[46%] lg:flex-col lg:justify-between lg:px-14 lg:py-14 xl:px-16">
        <div className="bg-grid-dark pointer-events-none absolute inset-0 opacity-35" />

        <div className="relative flex items-center gap-2 text-[14px] font-medium text-white/75">
          <Smartphone className="size-3.5" /> WhatsApp scheduling
        </div>

        {side === "default" ? (
          <div className="relative">
            <h2 className="max-w-md text-balance font-display text-[48px] font-extrabold leading-[1.04] tracking-[-0.035em] xl:text-[52px]">
              Write it now. Send it when the time is right.
            </h2>
            <p className="mt-4 max-w-sm text-[17.5px] leading-relaxed text-white/80">
              PaceSend keeps your WhatsApp messages, reminders and receipts moving on time — without you pinned to your phone.
            </p>
            <ul className="mt-8 space-y-3 text-[16.5px] text-white/90">
              {[
                "Link your own WhatsApp number by scanning a QR code",
                "Human-paced sends with automatic opt-out handling",
                "Free plan with 50 messages every month",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-lime" strokeWidth={2.6} />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div />
        )}

        <div className="relative rounded-2xl border border-white/[0.06] bg-[#120d21]/75 p-4.5 backdrop-blur-md shadow-[0_20px_50px_rgba(10,0,40,0.45)]">
          <div className="flex items-center justify-between text-[13px] text-white/65">
            <span className="font-medium">Messages · Today</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-white/85">
              <CircleCheck className="size-3.5 text-lime" strokeWidth={2.2} /> Number connected
            </span>
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.06] px-3.5 py-2.5">
              <span className="flex size-7.5 items-center justify-center rounded-full bg-white/15 text-[12.5px] font-bold text-white">
                AO
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">Ada O. · order ready for pickup</div>
                <div className="mt-0.5 flex items-center gap-1 font-mono text-[12.5px] text-white/60">
                  <Clock3 className="size-3 text-pink" /> 11:30 AM
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-white/85">
                <Clock3 className="size-3.5 text-warn" strokeWidth={2.2} /> Scheduled
              </span>
            </div>
            <div className="flex items-center gap-3 rounded-xl px-3.5 py-2 opacity-75">
              <span className="flex size-7.5 items-center justify-center rounded-full bg-white/10 text-[12.5px] font-bold text-white">
                TB
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium">Tunde B. · receipt.pdf</div>
                <div className="mt-0.5 font-mono text-[12.5px] text-white/55">Sent 9:00 AM</div>
              </div>
              <CheckCheck className="size-4 text-lime" />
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
        <input
          ref={ref}
          type={visible ? "text" : "password"}
          className={cn(inputClasses, "h-11 pr-11", className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-white"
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
