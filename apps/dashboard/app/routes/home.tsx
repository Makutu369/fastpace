import * as React from "react";
import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import {
  CalendarClock,
  Check,
  CheckCheck,
  ChevronsRight,
  CircleCheck,
  Clock3,
  FileText,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from "lucide-react";
import { FaqSection, MarketingFooter, MarketingNav, PricingSection } from "~/components/marketing";
import {
  AttachmentsFeatureCard,
  OfflineSafetyCard,
  OptOutFeatureCard,
  PacingFeatureCard,
  ReceiptsFeatureCard,
  StepComposeVisual,
  StepLinkVisual,
  StepTrackVisual,
  StatusGroupsFeatureCard,
  TeamFeatureCard,
} from "~/components/feature-showcase";
import { Button, buttonClasses } from "~/components/ui";
import { Switch } from "~/components/shadcn/switch";
import type { Plan } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { cn } from "~/lib/utils";

export function headers() {
  return {
    "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
  };
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const { plans } = await serverApi<{ plans: Plan[] }>(request, "/plans", { workspaceId: null });
    return { plans };
  } catch (err) {
    if (err instanceof ServerApiError) return { plans: null };
    throw err;
  }
}

export function meta() {
  return [
    { title: "PaceSend — Schedule WhatsApp messages on autopilot" },
    {
      name: "description",
      content:
        "Schedule WhatsApp messages, reminders and receipts from your own WhatsApp number. Human pacing, automatic opt-out handling and delivery receipts. Start free.",
    },
  ];
}

export default function HomePage() {
  const { plans } = useLoaderData<typeof loader>();
  const [showcaseMode, setShowcaseMode] = React.useState<"queue" | "timeline">("queue");

  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-white">
      <MarketingNav variant="home" />

      {/* ------------------------------------------------------------- Hero */}
      <section className="relative overflow-hidden">
        {/* Decorative Postiz-style white loop squiggle (left) */}
        <svg
          aria-hidden
          viewBox="0 0 180 140"
          fill="none"
          className="pointer-events-none absolute -left-8 top-44 hidden h-32 w-44 text-white/75 lg:block xl:left-4"
        >
          <path
            d="M2 52c28-14 54 18 42 36-10 15-30-6-10-22 22-18 58 6 44 36-12 24-40 12-28-14 14-28 58-22 86-4 18 12 26 30 14 48"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>

        {/* Decorative Postiz-style sparkles (right) */}
        <svg
          aria-hidden
          viewBox="0 0 120 120"
          fill="none"
          className="pointer-events-none absolute right-2 top-32 hidden size-28 text-white/75 lg:block xl:right-12"
        >
          <path
            d="M60 12c2 24 14 36 38 38-24 2-36 14-38 38-2-24-14-36-38-38 24-2 36-14 38-38Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M96 78c1 10 6 15 16 16-10 1-15 6-16 16-1-10-6-15-16-16 10-1 15-6 16-16Z"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>

        <div className="relative mx-auto w-full max-w-[1320px] px-4 pt-10 text-center sm:px-8 sm:pt-24">
          {/* Massive Postiz-style Display H1 with hot-pink hand-drawn underline */}
          <h1 className="mx-auto max-w-[1060px] animate-fade-up text-balance font-display text-[38px] font-extrabold leading-[1.05] tracking-[-0.04em] text-white sm:text-[58px] md:text-[70px] lg:text-[82px]">
            Schedule WhatsApp messages on{" "}
            <span className="relative inline-block whitespace-nowrap">
              <span className="relative z-10">autopilot</span>
              <svg
                aria-hidden
                viewBox="0 0 280 26"
                fill="none"
                className="pointer-events-none absolute -bottom-2 left-1/2 h-auto w-[108%] -translate-x-1/2 sm:-bottom-3"
              >
                <path
                  d="M4 17C62 6 164 4 274 9"
                  stroke="#FF4CE2"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
                <path
                  d="M28 22C96 15 190 13 256 16"
                  stroke="#FC69FF"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              </svg>
            </span>
          </h1>

          <p className="mx-auto mx-auto mt-6 max-w-[620px] animate-fade-up text-pretty text-[17.5px] leading-[1.55] text-ink-soft [animation-delay:110ms] sm:mt-8 sm:max-w-[780px] sm:text-[24px]">
            PaceSend holds your reminders, follow-ups and receipts and sends them right on time — paced like a human, paused when your phone is offline, respectful of every opt-out.
          </p>

          {/* Postiz signature white pill button + outline pill */}
          <div className="mt-9 flex animate-fade-up flex-wrap items-center justify-center gap-3 [animation-delay:160ms]">
            <Link to="/signup" className={buttonClasses({ variant: "primary", size: "lg", className: "group px-7 text-[16.5px] sm:px-8 sm:text-[18px]" })}>
              Start for $0
              <ChevronsRight className="size-4.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a href="#how-it-works" className={buttonClasses({ variant: "secondary", size: "lg", className: "px-6 text-[16px] sm:px-7 sm:text-[17.5px]" })}>
              See how it works
            </a>
          </div>

          <p className="mt-4 animate-fade-up text-[15px] text-ink-mute [animation-delay:200ms]">
            Free forever plan · 50 messages a month · No card required
          </p>

          {/* Postiz signature dual-label pink/purple toggle */}
          <div className="mt-10 flex animate-fade-up items-center justify-center gap-2.5 text-[15px] sm:mt-12 sm:gap-3.5 sm:text-[16px] [animation-delay:260ms]">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowcaseMode("queue")}
              className={cn(
                "h-auto rounded-full px-2.5 py-1 font-medium hover:bg-white/[0.06]",
                showcaseMode === "queue" ? "text-white" : "text-ink-mute hover:text-ink-soft",
              )}
            >
              Live preview
            </Button>
            <Switch
              checked={showcaseMode === "timeline"}
              onCheckedChange={(checked) => setShowcaseMode(checked ? "timeline" : "queue")}
              aria-label="Toggle between visual queue and pacing timeline preview"
              className="h-7 w-13 bg-white/15 p-1 data-[state=checked]:bg-white data-[state=unchecked]:bg-white/15 hover:bg-white/25 data-[state=checked]:hover:bg-white [&>span]:size-5 [&>span]:bg-white [&>span]:shadow [&>span]:transition-transform [&>span]:duration-200 [&>span]:data-[state=checked]:translate-x-6 [&>span]:data-[state=checked]:bg-[#0e0e0e]"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowcaseMode("timeline")}
              className={cn(
                "h-auto rounded-full px-2.5 py-1 font-medium hover:bg-white/[0.06]",
                showcaseMode === "timeline" ? "text-white" : "text-ink-mute hover:text-ink-soft",
              )}
            >
              Pacing engine
            </Button>
          </div>

          {/* Signature Postiz Electric Purple Showcase Frame */}
          <div className="relative mx-auto mt-8 max-w-[1160px] animate-fade-up [animation-delay:300ms]">
            <div className="relative rounded-[28px] bg-brand p-3 sm:rounded-[34px] sm:p-5 lg:p-6">
              <AppPreview mode={showcaseMode} />
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- Trust strip */}
      <section className="mt-14 border-y border-white/[0.08] bg-paper-deep/80 sm:mt-20">
        <div className="mx-auto grid w-full max-w-[1320px] divide-y divide-white/[0.08] px-4 sm:grid-cols-2 sm:divide-y-0 sm:px-8 lg:grid-cols-4">
          {[
            { title: "No API approval", body: "Link your number with a QR code, just like WhatsApp Web." },
            { title: "Paced like a person", body: "One message at a time, with a gap you control." },
            { title: "Respects opt-outs", body: "STOP replies cancel anything still queued." },
            { title: "Simple pricing", body: "Start free, upgrade through Paystack when ready." },
          ].map((item) => (
            <div key={item.title} className="py-6 sm:px-6 sm:py-8 sm:first:pl-0 lg:border-l lg:border-white/[0.08] lg:first:border-l-0">
              <div className="font-display text-[17px] font-bold tracking-[-0.015em] text-white">{item.title}</div>
              <p className="mt-1.5 text-[15.5px] leading-relaxed text-ink-mute">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------ How it works */}
      <section id="how-it-works" className="scroll-mt-20 py-16 sm:py-28">
        <div className="mx-auto w-full max-w-[1320px] px-4 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
            <div>
              <h2 className="text-balance font-display text-[34px] font-bold leading-[1.07] tracking-[-0.035em] text-white sm:text-[44px] lg:text-[54px]">
                Three steps. Then it runs without you.
              </h2>
              <p className="mt-5 max-w-sm text-[18px] leading-relaxed text-ink-soft">
                No developers, no templates to learn, no new number to buy. If you can send a WhatsApp message, you can run PaceSend.
              </p>
              <Link to="/signup" className={buttonClasses({ variant: "primary", size: "md", className: "group mt-8" })}>
                Create a workspace
                <ChevronsRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <ol className="space-y-4">
              {STEPS.map((step) => (
                <li
                  key={step.n}
                  className="grid gap-4 rounded-3xl bg-surface p-5 sm:grid-cols-[52px_1fr] sm:gap-6 sm:rounded-[32px] sm:p-7"
                >
                  <span className="flex size-11 items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.06] font-mono text-[15px] font-bold text-white">
                    {step.n}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-display text-[23px] font-bold tracking-[-0.02em] text-white">{step.title}</h3>
                      <span className="inline-flex items-center gap-1.5 text-[14px] text-ink-mute">
                        <step.icon className="size-3.5" />
                        {step.meta}
                      </span>
                    </div>
                    <p className="mt-2 max-w-lg text-[16.5px] leading-relaxed text-ink-soft">{step.body}</p>
                    <div className="mt-5">{step.visual}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- Features */}
      <section id="features" className="scroll-mt-20 border-t border-white/[0.07] py-16 sm:py-28">
        <div className="mx-auto w-full max-w-[1320px] px-4 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance font-display text-[34px] font-bold leading-[1.07] tracking-[-0.035em] text-white sm:text-[44px] lg:text-[54px]">
              All the tools to send on time. Nothing that risks your number.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:mt-14 md:grid-cols-2 lg:grid-cols-3">
            <PacingFeatureCard />
            <AttachmentsFeatureCard />
            <ReceiptsFeatureCard />
            <OptOutFeatureCard />
            <StatusGroupsFeatureCard />
            <TeamFeatureCard />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Safety */}
      <section className="relative overflow-hidden border-t border-white/[0.07] bg-paper-deep">
        <div className="relative mx-auto grid w-full max-w-[1320px] gap-10 px-4 py-16 sm:gap-12 sm:px-8 sm:py-28 lg:grid-cols-[1fr_0.95fr] lg:items-center lg:gap-16">
          <div>
            <h2 className="text-balance font-display text-[34px] font-bold leading-[1.07] tracking-[-0.035em] text-white sm:text-[44px] lg:text-[52px]">
              Built to keep your number in good standing.
            </h2>
            <p className="mt-5 max-w-lg text-[18px] leading-relaxed text-ink-soft">
              WhatsApp watches for spammy behaviour. Everything in PaceSend is designed around sending the way a sensible business would — deliberately, with consent, and with brakes.
            </p>
            <ul className="mt-8 grid gap-x-8 gap-y-3.5 text-[16px] text-ink-soft sm:grid-cols-2">
              {[
                "Consent source saved for every contact",
                "Sending pauses the moment your phone disconnects",
                "10-minute grace window after reconnecting",
                "Uncertain sends are never retried blindly",
                "STOP replies cancel pending messages",
                "Automatic retries back off gently",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-lime" strokeWidth={2.6} />
                  <span className="leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <OfflineSafetyCard />
        </div>
      </section>

      <PricingSection initialPlans={plans} />
      <FaqSection />

      {/* --------------------------------------------------------- Final CTA */}
      <section className="border-t border-white/[0.07] py-14 sm:py-24">
        <div className="mx-auto w-full max-w-[1320px] px-4 sm:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-brand px-5 py-12 text-center sm:rounded-[32px] sm:px-12 sm:py-20">
            <div className="bg-dots pointer-events-none absolute inset-0 opacity-20" />
            <div className="relative mx-auto max-w-xl">
              <div className="mx-auto inline-flex items-center gap-2 text-[15px] font-medium text-white/90">
                <Check className="size-4" strokeWidth={2.4} /> First 50 messages free every month
              </div>
              <h2 className="mt-5 text-balance font-display text-[34px] font-extrabold leading-[1.05] tracking-[-0.035em] text-white sm:text-[44px] lg:text-[56px]">
                Start with tonight&apos;s reminder.
              </h2>
              <p className="mx-auto mt-4 max-w-md text-[18px] leading-relaxed text-white/85">
                Create a workspace, link your WhatsApp number and schedule your first message in the next five minutes.
              </p>
              <div className="mt-8 flex flex-col justify-center gap-3 min-[420px]:flex-row">
                <Link to="/signup" className={buttonClasses({ variant: "primary", size: "lg", className: "group w-full px-8 min-[420px]:w-auto" })}>
                  Start for $0
                  <ChevronsRight className="size-4.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  to="/pricing"
                  className="inline-flex h-12 w-full items-center justify-center rounded-full border border-white/30 bg-white/10 px-7 text-[16px] font-semibold text-white backdrop-blur-sm transition hover:bg-white/20 min-[420px]:w-auto sm:text-[17px]"
                >
                  Compare plans
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}

/* ------------------------------------------------------------- App preview */

function AppPreview({ mode }: { mode: "queue" | "timeline" }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#121214] text-left shadow-[0_30px_70px_rgba(10,0,40,0.55)]">
      {/* Window chrome */}
      <div className="flex h-11 items-center gap-3 border-b border-white/[0.08] bg-[#1a1919] px-4">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </div>
        <div className="mx-auto flex h-6.5 w-full max-w-[280px] items-center justify-center gap-1.5 rounded-full border border-white/10 bg-[#0e0e0e] text-[13px] text-ink-mute">
          <Lock className="size-2.5 text-brand-bright" /> app.pacesend.app/{mode === "queue" ? "messages" : "pacing"}
        </div>
        <div className="hidden items-center gap-1.5 text-[13.5px] font-medium text-ink-soft sm:flex">
          <CircleCheck className="size-4 text-lime" strokeWidth={2.2} /> Connected
        </div>
      </div>

      <div className="grid md:grid-cols-[200px_1fr]">
        {/* Mini sidebar */}
        <div className="hidden border-r border-white/[0.08] bg-[#141414] p-3.5 md:block">
          <div className="px-2.5 pb-2.5 font-display text-[14px] font-bold text-white">Ada&apos;s Kitchen</div>
          <div className="space-y-1 text-[14px]">
            {[
              { label: "Overview", active: false },
              { label: "Messages", active: mode === "queue", count: "3" },
              { label: "Pacing", active: mode === "timeline" },
              { label: "History", active: false },
              { label: "Contacts", active: false },
              { label: "Numbers", active: false, count: "1" },
            ].map((n) => (
              <div
                key={n.label}
                className={cn(
                  "flex items-center justify-between rounded-full px-2.5 py-2 transition",
                  n.active
                    ? "bg-white/[0.1] font-semibold text-white"
                    : "text-ink-mute",
                )}
              >
                {n.label}
                {n.count ? (
                  <span className={cn("font-mono text-[12px] tabular", n.active ? "text-white" : "text-ink-mute")}>
                    {n.count}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-white/[0.06] bg-[#1a1919] p-3">
            <div className="flex items-center justify-between text-[12.5px] text-ink-mute">
              <span>This month</span>
              <span className="font-mono tabular text-white">12 / 50</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-1/4 rounded-full bg-brand" />
            </div>
          </div>
        </div>

        {/* Main pane */}
        {mode === "queue" ? (
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-3">
                <span className="font-display text-[16px] font-bold text-white">Messages</span>
                <span className="flex items-center gap-2 text-[13.5px] text-ink-mute">
                  <span className="rounded-[5px] border border-white/10 px-1.5 py-[3px] text-[12.5px] font-medium leading-none text-brand-bright">
                    Upcoming 3
                  </span>
                  <span className="hidden sm:inline">Sent 12</span>
                </span>
              </div>
              <span className="inline-flex h-7 items-center gap-1 rounded-full bg-white px-3 text-[13.5px] font-semibold text-[#0e0e0e]">
                + Schedule
              </span>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {[
                {
                  day: "Today",
                  time: "9:00 AM",
                  initial: "A",
                  name: "Ada O.",
                  msg: "Good morning! Your order #1042 is ready for pickup today.",
                  status: "Read",
                  tone: "read",
                },
                {
                  day: "Today",
                  time: "11:30 AM",
                  initial: "T",
                  name: "Tunde B.",
                  msg: "Here's the receipt for your delivery. Thank you!",
                  file: "receipt.pdf",
                  status: "Scheduled",
                  tone: "scheduled",
                },
                {
                  day: "Today",
                  time: "2:00 PM",
                  initial: "C",
                  name: "Chioma E.",
                  msg: "Weekend special: 10% off all rice plates. Reply STOP to opt out.",
                  status: "Scheduled",
                  tone: "scheduled",
                },
              ].map((row, i) => (
                <div
                  key={row.name}
                  className={cn(
                    "flex items-start gap-3 px-4 py-3.5 sm:gap-4 sm:px-5",
                    i === 1 ? "bg-white/[0.025]" : "",
                  )}
                >
                  <div className="hidden w-[64px] shrink-0 sm:block">
                    <div className="text-[13px] font-medium text-ink-mute">{row.day}</div>
                    <div className="mt-0.5 font-mono text-[13px] tabular text-ink-soft">{row.time}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="flex size-5.5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11.5px] font-bold text-ink-soft">
                        {row.initial}
                      </span>
                      <span className="truncate text-[15px] font-semibold text-white">{row.name}</span>
                      <span className="ml-auto shrink-0 sm:hidden">
                        <PreviewStatus tone={row.tone} label={row.status} />
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[14.5px] text-ink-soft sm:pl-7.5">{row.msg}</p>
                    {row.file ? (
                      <div className="mt-2 sm:pl-7.5">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1a1919] px-2 py-0.5 text-[13px] text-ink-soft">
                          <FileText className="size-3 text-brand-bright" /> {row.file}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <div className="hidden shrink-0 sm:block">
                    <PreviewStatus tone={row.tone} label={row.status} />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#141414] px-4 py-2.5 text-[13px] text-ink-mute sm:px-5">
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="size-3.5 text-brand-bright" /> Pacing: 1 message every 3s
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-lime" /> Opt-outs cancel queued messages automatically
              </span>
            </div>
          </div>
        ) : (
          <div className="min-w-0 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display text-[17px] font-bold text-white">Human Pacing Engine</div>
                <div className="mt-0.5 text-[14.5px] text-ink-mute">
                  Every message waits a safe gap before dispatching from your linked phone.
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                <Zap className="size-3.5 text-pink" strokeWidth={2.2} /> Active · 3s gap
              </span>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                { label: "Send rate", value: "20 / min", note: "Safe spacing enabled" },
                { label: "Offline grace", value: "10 min", note: "Auto-pause & resume" },
                { label: "Duplicate guard", value: "On", note: "Never retries blindly" },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-white/[0.06] bg-[#1a1919] p-4">
                  <div className="text-[13.5px] font-medium text-ink-mute">{stat.label}</div>
                  <div className="mt-2 font-display text-[26px] font-extrabold text-white">{stat.value}</div>
                  <div className="mt-1 text-[14px] text-brand-bright">{stat.note}</div>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-end gap-3 rounded-2xl border border-white/[0.06] bg-[#1a1919] p-5">
              {[42, 68, 54, 82, 60, 74, 48, 66].map((h, idx) => (
                <div key={idx} className="flex flex-1 flex-col items-center gap-2">
                  <div
                    className={cn(
                      "w-full rounded-t-md",
                      idx === 3 ? "bg-pink" : "bg-brand-bright",
                    )}
                    style={{ height: `${h}px` }}
                  />
                  <span className="font-mono text-[11.5px] text-ink-mute">+{idx * 3}s</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PreviewStatus({ tone, label }: { tone: string; label: string }) {
  const read = tone === "read";
  const Icon = read ? CircleCheck : Clock3;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium leading-none whitespace-nowrap text-ink-soft">
      <Icon className={cn("size-3.5 shrink-0", read ? "text-lime" : "text-warn")} strokeWidth={2.2} aria-hidden />
      {label}
    </span>
  );
}

/* -------------------------------------------------------------- How it works */

const STEPS = [
  {
    n: "01",
    title: "Link your number",
    meta: "About a minute",
    icon: Smartphone,
    body: "Add your business number and scan the QR code with WhatsApp on your phone. It links the same way WhatsApp Web does — no API approval, no new number.",
    visual: <StepLinkVisual />,
  },
  {
    n: "02",
    title: "Write it once",
    meta: "Text + one attachment",
    icon: CalendarClock,
    body: "Type the message, attach a photo or PDF if it helps, and pick the day and time in your timezone. Send it now or schedule it for later.",
    visual: <StepComposeVisual />,
  },
  {
    n: "03",
    title: "PaceSend handles the rest",
    meta: "Receipts included",
    icon: CheckCheck,
    body: "We send on time, pace messages like a person would, track delivery and read receipts, and pause the queue if your phone goes offline.",
    visual: <StepTrackVisual />,
  },
];
