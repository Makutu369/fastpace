import * as React from "react";
import { Link } from "react-router";
import { ArrowUpRight, Check, ChevronDown, ShieldCheck } from "lucide-react";
import { api, errorMessage } from "~/lib/api";
import { money, planIntervalLabel } from "~/lib/format";
import type { Plan } from "~/lib/types";
import { cn } from "~/lib/utils";
import { Logo } from "./Logo";
import { buttonClasses, Spinner } from "./ui";

/* ------------------------------------------------------------------- Nav */

export function MarketingNav({ variant = "home" }: { variant?: "home" | "pricing" }) {
  const prefix = variant === "home" ? "" : "/";
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[60px] w-full max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          to="/"
          aria-label="Fastpace home"
          className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        >
          <Logo />
        </Link>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          <a
            href={`${prefix}#how-it-works`}
            className="rounded-md px-3 py-1.5 text-[13.5px] font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink"
          >
            How it works
          </a>
          <a
            href={`${prefix}#features`}
            className="rounded-md px-3 py-1.5 text-[13.5px] font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink"
          >
            Features
          </a>
          <Link
            to="/pricing"
            className="rounded-md px-3 py-1.5 text-[13.5px] font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink"
          >
            Pricing
          </Link>
          <a
            href={`${prefix}#faq`}
            className="rounded-md px-3 py-1.5 text-[13.5px] font-medium text-ink-soft transition hover:bg-paper-deep hover:text-ink"
          >
            FAQ
          </a>
        </nav>
        <div className="flex items-center gap-1.5">
          <Link to="/login" className={buttonClasses({ variant: "ghost", size: "sm", className: "px-3" })}>
            Log in
          </Link>
          <Link to="/signup" className={buttonClasses({ variant: "primary", size: "sm", className: "px-3.5" })}>
            Start free
          </Link>
        </div>
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------- Pricing */

export function PlanCard({
  plan,
  highlight,
  action,
  current,
}: {
  plan: Plan;
  highlight?: boolean;
  action?: React.ReactNode;
  current?: boolean;
}) {
  const isFree = plan.priceMinor === 0;
  const features = plan.features?.length
    ? plan.features
    : [
        `${plan.limits.maxAccounts} WhatsApp number${plan.limits.maxAccounts === 1 ? "" : "s"}`,
        `${plan.limits.maxMessagesPerMonth.toLocaleString()} messages / month`,
        `${plan.limits.maxContacts.toLocaleString()} contacts`,
      ];
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-xl border p-6",
        highlight ? "border-ink bg-ink text-white shadow-lift" : "border-line bg-surface shadow-card",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className={cn("text-[15px] font-semibold tracking-[-0.01em]", highlight ? "text-white" : "text-ink")}>{plan.name}</h3>
        {current ? (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-medium",
              highlight ? "bg-white/15 text-white" : "bg-paper-deep text-ink-soft",
            )}
          >
            Current plan
          </span>
        ) : highlight ? (
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white">Most popular</span>
        ) : null}
      </div>
      {plan.description ? (
        <p className={cn("mt-1.5 min-h-[40px] text-[13px] leading-relaxed", highlight ? "text-white/60" : "text-ink-mute")}>
          {plan.description}
        </p>
      ) : (
        <div className="min-h-[40px]" />
      )}

      <div className="mt-5 flex items-baseline gap-1.5">
        <span
          className={cn(
            "text-[38px] font-semibold leading-none tracking-[-0.045em] tabular",
            highlight ? "text-white" : "text-ink",
          )}
        >
          {isFree ? "$0" : money(plan.priceMinor, plan.currency)}
        </span>
        <span className={cn("text-[13px]", highlight ? "text-white/55" : "text-ink-mute")}>
          {isFree ? "forever" : planIntervalLabel(plan.interval)}
        </span>
      </div>

      <div className="mt-6">{action}</div>

      <ul className={cn("mt-6 space-y-2.5 border-t pt-5 text-[13px]", highlight ? "border-white/12 text-white/80" : "border-line-soft text-ink-soft")}>
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5">
            <Check
              className={cn("mt-[3px] size-3.5 shrink-0", highlight ? "text-[#7ee2b8]" : "text-brand")}
              strokeWidth={2.4}
            />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PricingSection({ compact = false }: { compact?: boolean }) {
  const [plans, setPlans] = React.useState<Plan[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await api<{ plans: Plan[] }>("/plans", { workspaceId: null });
      setPlans(res.plans);
    } catch (err) {
      setError(errorMessage(err, "We couldn't load the plans right now."));
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <section id="pricing" className={cn("scroll-mt-16", compact ? "pb-20 pt-10 sm:pb-24 sm:pt-14" : "border-t border-line/80 py-20 sm:py-28")}>
      <div className="mx-auto w-full max-w-[1120px] px-5 sm:px-8">
        {!compact ? (
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">Pricing</p>
              <h2 className="mt-3 text-balance text-[34px] font-semibold leading-[1.06] tracking-[-0.04em] text-ink sm:text-[42px]">
                Start free. Upgrade when it pays for itself.
              </h2>
            </div>
            <p className="max-w-sm text-[14.5px] leading-relaxed text-ink-soft">
              Prices in US dollars. No setup fees, no contracts, no WhatsApp API paperwork. Cancel renewal whenever you like.
            </p>
          </div>
        ) : null}

        {error ? (
          <div className="mx-auto mt-10 max-w-md rounded-xl border border-line bg-surface p-6 text-center">
            <p className="text-sm text-ink-soft">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className={buttonClasses({ variant: "secondary", size: "sm", className: "mt-4" })}
            >
              Try again
            </button>
          </div>
        ) : !plans ? (
          <div className="flex justify-center py-20">
            <Spinner className="size-5" />
          </div>
        ) : (
          <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4", compact ? "mt-2" : "mt-12")}>
            {plans.map((plan) => {
              const featured = plan.code === "starter";
              return (
                <PlanCard
                  key={plan.code}
                  plan={plan}
                  highlight={featured}
                  action={
                    <Link
                      to={`/signup?plan=${encodeURIComponent(plan.code)}`}
                      className={buttonClasses({
                        variant: featured ? "light" : "secondary",
                        className: "w-full",
                      })}
                    >
                      {plan.priceMinor === 0 ? "Start free" : `Choose ${plan.name}`}
                    </Link>
                  }
                />
              );
            })}
          </div>
        )}
        <p className="mt-6 text-[12.5px] text-ink-mute">
          Prices exclude applicable taxes. Payments are processed securely by Paystack — cards, bank transfer and USSD.
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------- FAQ */

const FAQS = [
  {
    q: "Do I need WhatsApp Business API approval?",
    a: "No. Fastpace links your existing WhatsApp number the same way WhatsApp Web does — you scan a QR code from your phone. Your chats, contacts and number stay yours, and you can unlink at any time from WhatsApp or from Fastpace.",
  },
  {
    q: "Will using Fastpace get my number banned?",
    a: "We can't promise what WhatsApp will do, so we built Fastpace to stay on the safe side: you set a minimum gap between messages (pacing), we pause your queue automatically if your phone disconnects, opt-out replies like STOP cancel queued messages instantly, and we never blindly retry a send that might have already gone through.",
  },
  {
    q: "What can I schedule?",
    a: "Text messages and one attachment per message — an image, video, audio clip or document like a PDF receipt. Pick the exact date and time in your timezone, or send immediately.",
  },
  {
    q: "What happens if my phone is offline at send time?",
    a: "Your WhatsApp number is linked to your phone, so sending needs it online. If it's disconnected, Fastpace pauses that message and the rest of the queue with it. When you reconnect within 10 minutes of the scheduled time, we send it; after that we mark it as not sent so you can decide what to do.",
  },
  {
    q: "How does billing work?",
    a: "Every workspace starts on the free plan. Paid plans are billed monthly in US dollars through Paystack. You can cancel renewal at any time and keep your plan until the end of the period you paid for — after that your workspace drops back to the free plan and your data stays intact.",
  },
  {
    q: "Can my team use it too?",
    a: "Yes. Invite teammates to your workspace as admins or members. Admins can manage numbers, contacts, messages and billing; members can view everything and schedule messages without touching billing or workspace settings.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-16 border-t border-line/80 py-20 sm:py-24">
      <div className="mx-auto grid w-full max-w-[1120px] gap-10 px-5 sm:px-8 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">FAQ</p>
          <h2 className="mt-3 text-balance text-[30px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[36px]">
            Questions, answered plainly.
          </h2>
          <p className="mt-4 max-w-xs text-[14px] leading-relaxed text-ink-soft">
            Still unsure? Write to{" "}
            <a href="mailto:hello@fastpace.app" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
              hello@fastpace.app
            </a>{" "}
            and a real person will reply.
          </p>
        </div>
        <div className="border-t border-line">
          {FAQS.map((item) => (
            <details key={item.q} className="group border-b border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-[15px] font-medium tracking-[-0.01em] text-ink [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="size-4 shrink-0 text-ink-mute transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <p className="max-w-2xl pb-5 text-[14px] leading-relaxed text-ink-soft">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- Footer */

export function MarketingFooter() {
  return (
    <footer className="border-t border-line/80 bg-paper">
      <div className="mx-auto grid w-full max-w-[1120px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-3 text-[13.5px] leading-relaxed text-ink-soft">
            Schedule WhatsApp messages from your own number. Paced like a person, paused when your phone is offline.
          </p>
        </div>
        <div>
          <div className="kicker uppercase">Product</div>
          <ul className="mt-3.5 space-y-2.5 text-[13.5px] text-ink-soft">
            <li>
              <a href="/#how-it-works" className="hover:text-ink">
                How it works
              </a>
            </li>
            <li>
              <a href="/#features" className="hover:text-ink">
                Features
              </a>
            </li>
            <li>
              <Link to="/pricing" className="hover:text-ink">
                Pricing
              </Link>
            </li>
            <li>
              <a href="/#faq" className="hover:text-ink">
                FAQ
              </a>
            </li>
          </ul>
        </div>
        <div>
          <div className="kicker uppercase">Account</div>
          <ul className="mt-3.5 space-y-2.5 text-[13.5px] text-ink-soft">
            <li>
              <Link to="/signup" className="hover:text-ink">
                Create an account
              </Link>
            </li>
            <li>
              <Link to="/login" className="hover:text-ink">
                Log in
              </Link>
            </li>
            <li>
              <Link to="/forgot-password" className="hover:text-ink">
                Reset password
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <div className="kicker uppercase">Contact</div>
          <ul className="mt-3.5 space-y-2.5 text-[13.5px] text-ink-soft">
            <li>
              <a href="mailto:hello@fastpace.app" className="hover:text-ink">
                hello@fastpace.app
              </a>
            </li>
            <li className="text-ink-mute">Built for WhatsApp-first businesses</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line/80">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-5 py-5 text-[12.5px] text-ink-mute sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>© {new Date().getFullYear()} Fastpace. All rights reserved.</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" /> Payments secured by Paystack · USD
          </span>
        </div>
      </div>
    </footer>
  );
}

export { ArrowUpRight };
