import * as React from "react";
import { Link, useLocation } from "react-router";
import { ArrowUpRight, Check, ChevronDown, ChevronsRight, Menu, ShieldCheck, X } from "lucide-react";
import { api, errorMessage } from "~/lib/api";
import { money, planIntervalLabel } from "~/lib/format";
import type { Plan } from "~/lib/types";
import { cn } from "~/lib/utils";
import { Logo } from "./Logo";
import { buttonClasses, Spinner } from "./ui";

/* ------------------------------------------------------------------- Nav */

export function MarketingNav({ variant = "home" }: { variant?: "home" | "pricing" }) {
  const prefix = variant === "home" ? "" : "/";
  const location = useLocation();
  const [menuOpen, setMenuOpen] = React.useState(false);

  React.useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  React.useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const links = [
    { href: `${prefix}#how-it-works`, label: "How it works" },
    { href: `${prefix}#features`, label: "Features" },
    { href: "/pricing", label: "Pricing", internal: true },
    { href: `${prefix}#faq`, label: "FAQ" },
  ] as const;

  const close = () => setMenuOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-paper/85 backdrop-blur-xl sm:border-transparent">
      <div className="mx-auto flex h-16 w-full max-w-[1320px] items-center justify-between gap-3 px-4 sm:h-[84px] sm:gap-4 sm:px-8">
        <Link
          to="/"
          aria-label="PaceSend home"
          className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
        >
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {links.map((link) =>
            "internal" in link ? (
              <Link
                key={link.label}
                to={link.href}
                className="rounded-full px-4 py-2 text-[16px] font-medium text-ink-soft transition hover:bg-white/[0.06] hover:text-white"
              >
                {link.label}
              </Link>
            ) : (
              <a
                key={link.label}
                href={link.href}
                className="rounded-full px-4 py-2 text-[16px] font-medium text-ink-soft transition hover:bg-white/[0.06] hover:text-white"
              >
                {link.label}
              </a>
            ),
          )}
        </nav>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <Link
            to="/login"
            prefetch="intent"
            className={buttonClasses({
              variant: "secondary",
              size: "sm",
              className: "hidden h-11 px-5 text-[15.5px] sm:inline-flex",
            })}
          >
            Log In
          </Link>
          <Link
            to="/signup"
            prefetch="intent"
            aria-label="Start for $0"
            className={buttonClasses({
              variant: "primary",
              size: "sm",
              className: "group h-10 px-4 text-[15px] sm:h-11 sm:px-5.5 sm:text-[15.5px]",
            })}
          >
            <span className="sm:hidden">Start free</span>
            <span className="hidden sm:inline">Start for $0</span>
            <ChevronsRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="marketing-mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-ink-soft transition hover:bg-white/[0.08] hover:text-white md:hidden"
          >
            {menuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div
          id="marketing-mobile-nav"
          className="animate-fade-in border-t border-white/[0.07] bg-paper/95 backdrop-blur-xl md:hidden"
        >
          <nav className="mx-auto w-full max-w-[1320px] px-4 py-3" aria-label="Mobile">
            <ul className="divide-y divide-white/[0.06]">
              {links.map((link) => (
                <li key={link.label}>
                  {"internal" in link ? (
                    <Link
                      to={link.href}
                      onClick={close}
                      className="flex items-center justify-between py-3.5 text-[17px] font-medium text-ink-soft transition hover:text-white"
                    >
                      {link.label}
                      <ChevronsRight className="size-4 text-ink-mute" aria-hidden />
                    </Link>
                  ) : (
                    <a
                      href={link.href}
                      onClick={close}
                      className="flex items-center justify-between py-3.5 text-[17px] font-medium text-ink-soft transition hover:text-white"
                    >
                      {link.label}
                      <ChevronsRight className="size-4 text-ink-mute" aria-hidden />
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-col gap-2 pb-3">
              <Link
                to="/login"
                prefetch="intent"
                onClick={close}
                className={buttonClasses({ variant: "secondary", size: "lg", className: "w-full" })}
              >
                Log in
              </Link>
              <Link
                to="/signup"
                prefetch="intent"
                onClick={close}
                className={buttonClasses({ variant: "primary", size: "lg", className: "w-full" })}
              >
                Start for $0
                <ChevronsRight className="size-4" />
              </Link>
            </div>
          </nav>
        </div>
      ) : null}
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
        plan.limits.maxMessagesPerMonth == null
          ? "Unlimited scheduled messages"
          : `${plan.limits.maxMessagesPerMonth.toLocaleString()} scheduled messages / month`,
        `${plan.limits.maxContacts.toLocaleString()} contacts`,
      ];
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-3xl p-6 transition-all duration-200",
        highlight ? "bg-brand text-white shadow-lift" : "bg-surface hover:bg-surface-raised/80",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-[19px] font-bold tracking-[-0.015em] text-white">{plan.name}</h3>
        {current ? (
          <span
            className={cn(
              "shrink-0 rounded-[5px] border px-1.5 py-[3px] font-mono text-[11px] font-medium uppercase leading-none tracking-[0.08em]",
              highlight ? "border-white/30 text-white" : "border-brand-bright/35 text-brand-bright",
            )}
          >
            Current plan
          </span>
        ) : highlight ? (
          <span className="shrink-0 rounded-[5px] border border-white/30 px-1.5 py-[3px] font-mono text-[11px] font-medium uppercase leading-none tracking-[0.08em] text-white">
            Most popular
          </span>
        ) : null}
      </div>
      {plan.description ? (
        <p className={cn("mt-2 min-h-[42px] text-[15.5px] leading-relaxed", highlight ? "text-white/80" : "text-ink-mute")}>
          {plan.description}
        </p>
      ) : (
        <div className="min-h-[42px]" />
      )}

      <div className="mt-5 flex items-baseline gap-1.5">
        <span className="font-display text-[50px] font-extrabold leading-none tracking-[-0.04em] text-white tabular">
          {money(plan.priceMinor, plan.currency)}
        </span>
        <span className={cn("text-[15.5px]", highlight ? "text-white/70" : "text-ink-mute")}>
          {isFree ? "forever" : planIntervalLabel(plan.interval)}
        </span>
      </div>

      <div className="mt-6">{action}</div>

      <ul
        className={cn(
          "mt-6 space-y-2.5 border-t border-white/10 pt-5 text-[15.5px]",
          highlight ? "text-white/90" : "text-ink-soft",
        )}
      >
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5">
            <Check
              className={cn("mt-[3px] size-4 shrink-0", highlight ? "text-lime" : "text-brand-bright")}
              strokeWidth={2.6}
            />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PricingSection({
  compact = false,
  initialPlans = null,
}: {
  compact?: boolean;
  initialPlans?: Plan[] | null;
}) {
  const [plans, setPlans] = React.useState<Plan[] | null>(() => initialPlans);
  const [error, setError] = React.useState<string | null>(() =>
    initialPlans ? null : "We couldn't load the plans right now.",
  );

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await api<{ plans: Plan[] }>("/plans", { workspaceId: null });
      setPlans(res.plans);
    } catch (err) {
      setError(errorMessage(err, "We couldn't load the plans right now."));
    }
  }, []);

  return (
    <section
      id="pricing"
      className={cn("scroll-mt-20", compact ? "pb-24 pt-12 sm:pb-28 sm:pt-16" : "border-t border-white/[0.07] py-24 sm:py-28")}
    >
      <div className="mx-auto w-full max-w-[1320px] px-5 sm:px-8">
        {!compact ? (
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance font-display text-[34px] font-bold leading-[1.06] tracking-[-0.035em] text-white sm:text-[44px] lg:text-[54px]">
              Start free. Upgrade when it pays for itself.
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[18px] leading-relaxed text-ink-soft">
              Simple pricing. No setup fees, no contracts, no WhatsApp API paperwork. Start free and upgrade when it pays for itself.
            </p>
          </div>
        ) : null}

        {error ? (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border border-white/[0.05] bg-surface p-6 text-center">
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
            <Spinner className="size-6" />
          </div>
        ) : (
          <div className={cn("grid gap-5 sm:grid-cols-2 xl:grid-cols-4", compact ? "mt-2" : "mt-14")}>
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
                        variant: featured ? "primary" : "secondary",
                        className: "w-full",
                      })}
                    >
                      {plan.priceMinor === 0 ? `Start for ${money(0, plan.currency)}` : `Choose ${plan.name}`}
                    </Link>
                  }
                />
              );
            })}
          </div>
        )}
        <p className="mt-8 text-center text-[15px] text-ink-mute">
          Prices in Ghanaian cedis (GHS), excluding applicable taxes. Payments are processed securely by Paystack — mobile money, card and bank transfer.
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------- FAQ */

const FAQS = [
  {
    q: "Do I need WhatsApp Business API approval?",
    a: "No. PaceSend links your existing WhatsApp number the same way WhatsApp Web does — you scan a QR code from your phone. Your chats, contacts and number stay yours, and you can unlink at any time from WhatsApp or from PaceSend.",
  },
  {
    q: "Will using PaceSend get my number banned?",
    a: "We can't promise what WhatsApp will do, so we built PaceSend to stay on the safe side: you set a minimum gap between messages (pacing), we pause your queue automatically if your phone disconnects, opt-out replies like STOP cancel queued messages instantly, and we never blindly retry a send that might have already gone through.",
  },
  {
    q: "What can I schedule?",
    a: "Text messages, one attachment per message — an image, video, audio clip or document like a PDF receipt — in individual chats on any plan. Paid plans add WhatsApp group chats and Status posts. Pick the exact date and time in your timezone, or send immediately.",
  },
  {
    q: "What happens if my phone is offline at send time?",
    a: "Your WhatsApp number is linked to your phone, so sending needs it online. If it's disconnected, PaceSend pauses that message and the rest of the queue with it. When you reconnect within 10 minutes of the scheduled time, we send it; after that we mark it as not sent so you can decide what to do.",
  },
  {
    q: "How does billing work?",
    a: "Every workspace starts on the free plan. Paid plans are billed monthly in Ghanaian cedis (GHS) through Paystack. You can switch plans anytime and keep your plan until the end of the period you paid for — after that your workspace drops back to the free plan and your data stays intact.",
  },
  {
    q: "Can my team use it too?",
    a: "Yes. Invite teammates to your workspace as admins or members. Admins can manage numbers, contacts, messages and billing; members can view everything and schedule messages without touching billing or workspace settings.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-white/[0.07] py-24 sm:py-28">
      <div className="mx-auto grid w-full max-w-[1320px] gap-12 px-5 sm:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-16">
        <div>
          <h2 className="text-balance font-display text-[30px] font-bold leading-[1.08] tracking-[-0.035em] text-white sm:text-[38px] lg:text-[48px]">
            Questions, answered plainly.
          </h2>
          <p className="mt-4 max-w-xs text-[17px] leading-relaxed text-ink-soft">
            Still unsure? Write to{" "}
            <a
              href="mailto:hello@pacesend.app"
              className="font-medium text-brand-bright underline decoration-brand-bright/40 underline-offset-4 transition hover:text-pink hover:decoration-pink"
            >
              hello@pacesend.app
            </a>{" "}
            and a real person will reply.
          </p>
        </div>
        <div className="divide-y divide-white/10 rounded-3xl bg-surface px-6 sm:px-8">
          {FAQS.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left font-display text-[18px] font-semibold tracking-[-0.015em] text-white transition hover:text-brand-bright [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="size-4.5 shrink-0 text-ink-mute transition-transform duration-200 group-open:rotate-180 group-open:text-pink" />
              </summary>
              <p className="max-w-2xl pb-6 text-[16.5px] leading-relaxed text-ink-soft">{item.a}</p>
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
    <footer className="border-t border-white/[0.08] bg-[#0a0a0a]">
      <div className="mx-auto grid w-full max-w-[1320px] gap-10 px-5 py-16 sm:px-8 md:grid-cols-[1.45fr_1fr_1fr_1fr]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-[16px] leading-relaxed text-ink-soft">
            Schedule WhatsApp messages from your own number. Paced like a person, paused when your phone is offline.
          </p>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-white">Product</div>
          <ul className="mt-4 space-y-2.5 text-[16px] text-ink-soft">
            <li>
              <a href="/#how-it-works" className="transition hover:text-white">
                How it works
              </a>
            </li>
            <li>
              <a href="/#features" className="transition hover:text-white">
                Features
              </a>
            </li>
            <li>
              <Link to="/pricing" className="transition hover:text-white">
                Pricing
              </Link>
            </li>
            <li>
              <a href="/#faq" className="transition hover:text-white">
                FAQ
              </a>
            </li>
          </ul>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-white">Account</div>
          <ul className="mt-4 space-y-2.5 text-[16px] text-ink-soft">
            <li>
              <Link to="/signup" className="transition hover:text-white">
                Create an account
              </Link>
            </li>
            <li>
              <Link to="/login" className="transition hover:text-white">
                Log in
              </Link>
            </li>
            <li>
              <Link to="/forgot-password" className="transition hover:text-white">
                Reset password
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-white">Contact</div>
          <ul className="mt-4 space-y-2.5 text-[16px] text-ink-soft">
            <li>
              <a href="mailto:hello@pacesend.app" className="transition hover:text-brand-bright">
                hello@pacesend.app
              </a>
            </li>
            <li className="text-ink-mute">Built for WhatsApp-first businesses</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/[0.07]">
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-2 px-5 py-6 text-[15px] text-ink-mute sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>© {new Date().getFullYear()} PaceSend. All rights reserved.</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-brand-bright" /> Payments secured by Paystack
          </span>
        </div>
      </div>
    </footer>
  );
}

export { ArrowUpRight };
