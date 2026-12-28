import type * as React from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCheck,
  Clock3,
  FileText,
  Image as ImageIcon,
  Lock,
  Paperclip,
  PauseCircle,
  QrCode,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { FaqSection, MarketingFooter, MarketingNav, PricingSection } from "~/components/marketing";
import { Logo } from "~/components/Logo";
import { buttonClasses } from "~/components/ui";

export function meta() {
  return [
    { title: "Fastpace — Schedule WhatsApp messages from your own number" },
    {
      name: "description",
      content:
        "Schedule WhatsApp messages, reminders and receipts from your own WhatsApp number. Human pacing, automatic opt-out handling and delivery receipts. Start free.",
    },
  ];
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-paper">
      <MarketingNav variant="home" />

      {/* ------------------------------------------------------------- Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(55%_50%_at_50%_0%,rgba(14,122,83,0.08),transparent_70%)]" />
        <div className="relative mx-auto w-full max-w-[1120px] px-5 pt-16 text-center sm:px-8 sm:pt-20">
          <div className="mx-auto inline-flex animate-fade-up items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-medium text-ink-soft">
            <span className="size-1.5 rounded-full bg-brand" />
            Works with your existing WhatsApp number
          </div>
          <h1 className="mx-auto mt-6 max-w-[880px] animate-fade-up text-balance text-[42px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink [animation-delay:50ms] sm:text-[58px] lg:text-[68px]">
            Schedule WhatsApp messages from <span className="text-brand">your own number.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[600px] animate-fade-up text-pretty text-[16px] leading-relaxed text-ink-soft [animation-delay:100ms] sm:text-[17.5px]">
            Fastpace holds your messages, reminders and receipts and sends them when the moment is right — paced like a
            human, paused when your phone is offline, respectful of every opt-out.
          </p>
          <div className="mt-8 flex animate-fade-up flex-wrap items-center justify-center gap-2.5 [animation-delay:150ms]">
            <Link to="/signup" className={buttonClasses({ variant: "primary", size: "lg", className: "group" })}>
              Start free
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a href="#how-it-works" className={buttonClasses({ variant: "secondary", size: "lg" })}>
              See how it works
            </a>
          </div>
          <p className="mt-4 animate-fade-up text-[12.5px] text-ink-mute [animation-delay:200ms]">
            Free forever plan · 50 messages a month · No card required
          </p>

          <div className="relative mx-auto mt-14 max-w-[1040px] animate-fade-up [animation-delay:250ms] sm:mt-16">
            <div className="bg-grid mask-fade-b pointer-events-none absolute -inset-x-10 -top-10 bottom-0 -z-0 opacity-70" />
            <AppPreview />
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- Trust strip */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid w-full max-w-[1120px] gap-px px-5 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          {[
            { title: "No API approval", body: "Link your number with a QR code, like WhatsApp Web." },
            { title: "Paced like a person", body: "One message at a time, with a gap you control." },
            { title: "Respects opt-outs", body: "STOP replies cancel anything still queued." },
            { title: "Pays in US dollars", body: "Simple monthly plans through Paystack." },
          ].map((item) => (
            <div key={item.title} className="py-7 sm:px-6 sm:first:pl-0 lg:border-l lg:border-line lg:first:border-l-0">
              <div className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink">{item.title}</div>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-mute">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------ How it works */}
      <section id="how-it-works" className="scroll-mt-16 py-20 sm:py-28">
        <div className="mx-auto w-full max-w-[1120px] px-5 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">How it works</p>
              <h2 className="mt-3 text-balance text-[34px] font-semibold leading-[1.06] tracking-[-0.04em] text-ink sm:text-[42px]">
                Three steps. Then it runs without you.
              </h2>
              <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-ink-soft">
                No developers, no templates to learn, no new number to buy. If you can send a WhatsApp message, you can use
                Fastpace.
              </p>
              <Link to="/signup" className={buttonClasses({ variant: "secondary", className: "mt-7" })}>
                Create a workspace
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <ol className="border-t border-line">
              {STEPS.map((step) => (
                <li key={step.n} className="grid gap-5 border-b border-line py-8 sm:grid-cols-[48px_1fr] sm:gap-6">
                  <span className="font-mono text-[12px] font-medium text-ink-mute sm:pt-1">{step.n}</span>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">{step.title}</h3>
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-mute">
                        <step.icon className="size-3.5" />
                        {step.meta}
                      </span>
                    </div>
                    <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-ink-soft">{step.body}</p>
                    <div className="mt-5">{step.visual}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- Features */}
      <section id="features" className="scroll-mt-16 border-t border-line/80 py-20 sm:py-28">
        <div className="mx-auto w-full max-w-[1120px] px-5 sm:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">Features</p>
              <h2 className="mt-3 text-balance text-[34px] font-semibold leading-[1.06] tracking-[-0.04em] text-ink sm:text-[42px]">
                Everything you need to send on time. Nothing that gets your number in trouble.
              </h2>
            </div>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {/* Pacing — wide */}
            <FeaturePanel
              className="md:col-span-2"
              icon={<Clock3 className="size-4" />}
              title="A queue that behaves like a careful human"
              body="Blasting hundreds of messages in one second is how numbers get flagged. Fastpace sends one message at a time from each number, with a gap you control."
            >
              <div className="rounded-lg border border-line bg-paper p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-ink-soft">Send timeline</span>
                  <span className="rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-[10.5px] text-ink-soft">
                    3s gap
                  </span>
                </div>
                <div className="mt-5 flex items-end gap-3">
                  {[
                    { t: "09:00:00", h: 44, first: true },
                    { t: "09:00:03", h: 34 },
                    { t: "09:00:06", h: 40 },
                    { t: "09:00:09", h: 30 },
                    { t: "09:00:12", h: 38 },
                    { t: "09:00:15", h: 32 },
                  ].map((b) => (
                    <div key={b.t} className="flex flex-1 flex-col items-center gap-2">
                      <div
                        className={`w-full rounded-t-[3px] ${b.first ? "bg-brand" : "bg-brand/25"}`}
                        style={{ height: `${b.h}px` }}
                      />
                      <span className="hidden font-mono text-[9.5px] tabular text-ink-mute sm:block">{b.t}</span>
                    </div>
                  ))}
                </div>
              </div>
            </FeaturePanel>

            {/* Attachments */}
            <FeaturePanel
              icon={<Paperclip className="size-4" />}
              title="Text, plus one attachment"
              body="Send a photo, video, voice clip or PDF with your message — like a receipt, menu or delivery photo. Up to 20 MB."
            >
              <div className="flex flex-wrap gap-1.5">
                {[
                  { icon: <ImageIcon className="size-3.5" />, label: "photo.jpg" },
                  { icon: <FileText className="size-3.5" />, label: "receipt.pdf" },
                  { icon: <Paperclip className="size-3.5" />, label: "voice.ogg" },
                ].map((f) => (
                  <span
                    key={f.label}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-paper px-2 py-1 text-[11.5px] text-ink-soft"
                  >
                    {f.icon}
                    {f.label}
                  </span>
                ))}
              </div>
            </FeaturePanel>

            {/* Receipts */}
            <FeaturePanel
              icon={<CheckCheck className="size-4" />}
              title="Know what happened"
              body="Every send gets a timeline — sent, delivered, read — or a plain reason it failed. History keeps the full log."
            >
              <div className="space-y-2">
                {[
                  { label: "Sent", time: "09:00:00", done: true },
                  { label: "Delivered", time: "09:00:01", done: true },
                  { label: "Read", time: "09:04:12", done: true },
                ].map((r) => (
                  <div key={r.label} className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="inline-flex items-center gap-2 text-ink-soft">
                      <span className="flex size-4 items-center justify-center rounded-full bg-brand/10 text-brand">
                        <Check className="size-2.5" strokeWidth={3} />
                      </span>
                      {r.label}
                    </span>
                    <span className="font-mono text-[10.5px] tabular text-ink-mute">{r.time}</span>
                  </div>
                ))}
              </div>
            </FeaturePanel>

            {/* Opt-out */}
            <FeaturePanel
              icon={<ShieldCheck className="size-4" />}
              title="Opt-outs before they send"
              body="When someone replies STOP, UNSUBSCRIBE or CANCEL, we mark them opted out and cancel anything still queued for them."
            >
              <div className="space-y-2">
                <div className="ml-auto w-fit max-w-[85%] rounded-lg rounded-br-sm bg-brand-soft px-2.5 py-1.5 text-[11.5px] text-ink">
                  Weekend special: 10% off all rice plates.
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-lg rounded-bl-sm border border-line bg-paper px-2.5 py-1.5 text-[11.5px] font-medium text-ink">
                    STOP
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-ink-mute">
                    <ArrowRight className="size-3" /> 2 queued canceled
                  </span>
                </div>
              </div>
            </FeaturePanel>

            {/* Team */}
            <FeaturePanel
              icon={<Users className="size-4" />}
              title="Built for a small team"
              body="Invite the people who help you run things. Owners and admins manage numbers and billing; members can schedule and view history."
            >
              <div className="flex items-center gap-2">
                {[
                  { i: "AO", role: "Owner" },
                  { i: "TB", role: "Admin" },
                  { i: "CE", role: "Member" },
                ].map((m) => (
                  <div key={m.i} className="flex flex-1 items-center gap-2 rounded-md border border-line bg-paper px-2 py-1.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface text-[9.5px] font-semibold text-ink-soft">
                      {m.i}
                    </span>
                    <span className="truncate text-[11px] text-ink-soft">{m.role}</span>
                  </div>
                ))}
              </div>
            </FeaturePanel>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Safety */}
      <section className="border-t border-line/80 bg-ink text-white">
        <div className="mx-auto grid w-full max-w-[1120px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[1fr_0.95fr] lg:items-center lg:gap-16">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-white/40">Number safety</p>
            <h2 className="mt-3 text-balance text-[34px] font-semibold leading-[1.06] tracking-[-0.04em] sm:text-[42px]">
              Built to keep your number in good standing.
            </h2>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-white/60">
              WhatsApp watches for spammy behaviour. Everything in Fastpace is designed around sending the way a sensible
              business would — deliberately, with consent, and with brakes.
            </p>
            <ul className="mt-8 grid gap-x-8 gap-y-3.5 text-[13.5px] text-white/85 sm:grid-cols-2">
              {[
                "Consent source saved for every contact",
                "Queue pauses the moment your phone disconnects",
                "10-minute grace window after reconnecting",
                "Uncertain sends are never retried blindly",
                "STOP replies cancel pending messages",
                "Automatic retries back off gently",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-[#7ee2b8]" strokeWidth={2.6} />
                  <span className="leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-white/40">If your phone goes offline</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10.5px] text-white/70">
                <PauseCircle className="size-3" /> Automatic
              </span>
            </div>
            <ol className="mt-5">
              {[
                { time: "10:00", title: "Message is due", body: "“Your order is ready.”" },
                { time: "10:00", title: "Phone is offline", body: "Queue pauses. Nothing is lost or counted as sent.", warn: true },
                { time: "10:06", title: "You reconnect", body: "Within the 10-minute window, so it resumes right away.", ok: true },
                { time: "10:06", title: "Sent and tracked", body: "Delivery and read receipts flow back to history.", ok: true, last: true },
              ].map((s) => (
                <SafetyStep key={s.title} {...s} />
              ))}
            </ol>
            <p className="mt-4 border-t border-white/10 pt-4 text-[12px] leading-relaxed text-white/45">
              Still offline after 10 minutes? We mark it{" "}
              <span className="font-medium text-white/80">not sent</span> so you can decide what happens next — no surprise
              messages hours late.
            </p>
          </div>
        </div>
      </section>

      <PricingSection />
      <FaqSection />

      {/* --------------------------------------------------------- Final CTA */}
      <section className="border-t border-line/80 py-20 sm:py-24">
        <div className="mx-auto w-full max-w-[1120px] px-5 sm:px-8">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface px-6 py-14 sm:px-12 sm:py-16">
            <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative mx-auto max-w-xl text-center">
              <h2 className="text-balance text-[34px] font-semibold leading-[1.05] tracking-[-0.04em] text-ink sm:text-[44px]">
                Start with tonight&apos;s reminder.
              </h2>
              <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-ink-soft">
                Create a workspace, link your WhatsApp number and schedule your first message in the next five minutes.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-2.5">
                <Link to="/signup" className={buttonClasses({ variant: "primary", size: "lg" })}>
                  Create your workspace <ArrowRight className="size-4" />
                </Link>
                <Link to="/pricing" className={buttonClasses({ variant: "secondary", size: "lg" })}>
                  Compare plans
                </Link>
              </div>
              <p className="mt-4 text-[12.5px] text-ink-mute">Free plan includes 50 messages every month.</p>
            </div>
          </div>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}

/* ------------------------------------------------------------- App preview */

function AppPreview() {
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface text-left shadow-[0_1px_2px_rgba(13,13,12,0.05),0_40px_100px_-48px_rgba(13,13,12,0.35)]">
      {/* Browser chrome */}
      <div className="flex h-10 items-center gap-3 border-b border-line bg-paper-deep/60 px-3.5">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-line" />
          <span className="size-2.5 rounded-full bg-line" />
          <span className="size-2.5 rounded-full bg-line" />
        </div>
        <div className="mx-auto flex h-6 w-full max-w-[260px] items-center justify-center gap-1.5 rounded-md border border-line bg-surface text-[11px] text-ink-mute">
          <Lock className="size-2.5" /> app.fastpace.app/queue
        </div>
        <div className="hidden items-center gap-1.5 text-[11px] text-ink-mute sm:flex">
          <span className="size-1.5 rounded-full bg-brand" /> Connected
        </div>
      </div>

      <div className="grid md:grid-cols-[188px_1fr]">
        {/* Mini sidebar */}
        <div className="hidden border-r border-line bg-paper p-3 md:block">
          <div className="px-2 pb-2 text-[11px] font-semibold tracking-[-0.02em] text-ink">Ada&apos;s Kitchen</div>
          <div className="space-y-0.5 text-[11.5px]">
            {[
              { label: "Overview", active: false },
              { label: "Queue", active: true, count: "3" },
              { label: "History", active: false },
              { label: "Contacts", active: false },
              { label: "Numbers", active: false, count: "1" },
            ].map((n) => (
              <div
                key={n.label}
                className={`flex items-center justify-between rounded-md px-2 py-1.5 ${
                  n.active ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(13,13,12,0.05)]" : "text-ink-mute"
                }`}
              >
                {n.label}
                {n.count ? <span className="font-mono text-[10px] tabular text-ink-mute">{n.count}</span> : null}
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-md border border-line bg-surface p-2.5">
            <div className="flex items-center justify-between text-[10px] text-ink-mute">
              <span>Messages this month</span>
              <span className="font-mono tabular">12 / 50</span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
              <div className="h-full w-1/4 rounded-full bg-brand" />
            </div>
          </div>
        </div>

        {/* Queue pane */}
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex items-center gap-3">
              <span className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Queue</span>
              <span className="flex items-center gap-1.5 text-[11px] text-ink-mute">
                <span className="rounded-md bg-paper-deep px-1.5 py-0.5 font-medium text-ink">Upcoming 3</span>
                <span className="hidden sm:inline">Sent 12</span>
              </span>
            </div>
            <span className="inline-flex h-6 items-center gap-1 rounded-md bg-ink px-2.5 text-[11px] font-medium text-white">
              + Schedule
            </span>
          </div>

          <div className="divide-y divide-line-soft">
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
              <div key={row.name} className={`flex items-start gap-3 px-4 py-3 sm:gap-4 sm:px-5 ${i === 1 ? "bg-paper/70" : ""}`}>
                <div className="hidden w-[58px] shrink-0 sm:block">
                  <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-ink-mute">{row.day}</div>
                  <div className="mt-0.5 font-mono text-[10.5px] tabular text-ink-soft">{row.time}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-paper-deep text-[9px] font-semibold text-ink-soft">
                      {row.initial}
                    </span>
                    <span className="truncate text-[12.5px] font-medium text-ink">{row.name}</span>
                    <span className="ml-auto shrink-0 sm:hidden">
                      <StatusPill tone={row.tone} label={row.status} />
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[12px] text-ink-soft sm:pl-7">{row.msg}</p>
                  {row.file ? (
                    <div className="mt-1.5 sm:pl-7">
                      <span className="inline-flex items-center gap-1 rounded border border-line bg-surface px-1.5 py-0.5 text-[10.5px] text-ink-soft">
                        <FileText className="size-3" /> {row.file}
                      </span>
                    </div>
                  ) : null}
                </div>
                <div className="hidden shrink-0 sm:block">
                  <StatusPill tone={row.tone} label={row.status} />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper/60 px-4 py-2.5 text-[10.5px] text-ink-mute sm:px-5">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="size-3" /> Pacing: 1 message every 3s
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3" /> Opt-outs cancel queued messages automatically
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ tone, label }: { tone: string; label: string }) {
  const read = tone === "read";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
        read ? "border-brand/15 bg-brand-soft text-brand-deep" : "border-line bg-surface text-ink-soft"
      }`}
    >
      {label}
      {read ? <CheckCheck className="size-3" /> : null}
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
    visual: (
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink-soft">
          <QrCode className="size-3.5 text-ink-mute" /> Scan to link
        </span>
        <ArrowRight className="size-3.5 text-ink-mute" />
        <span className="inline-flex items-center gap-2 rounded-md border border-brand/15 bg-brand-soft px-2.5 py-1.5 text-[12px] font-medium text-brand-deep">
          <span className="size-1.5 rounded-full bg-brand" /> +234 801 234 5678 connected
        </span>
      </div>
    ),
  },
  {
    n: "02",
    title: "Write it once",
    meta: "Text + one attachment",
    icon: CalendarClock,
    body: "Type the message, attach a photo or PDF if it helps, and pick the day and time in your timezone. Send it now or schedule it for later.",
    visual: (
      <div className="max-w-md rounded-lg border border-line bg-surface p-3">
        <p className="text-[12.5px] leading-relaxed text-ink">
          Your order #1042 is ready for pickup today. Here&apos;s your receipt.
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-line bg-paper px-1.5 py-0.5 text-[11px] text-ink-soft">
            <FileText className="size-3" /> receipt.pdf
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10.5px] text-ink-mute">
            <Clock3 className="size-3" /> Tomorrow, 9:00 AM
          </span>
        </div>
      </div>
    ),
  },
  {
    n: "03",
    title: "Fastpace handles the rest",
    meta: "Receipts included",
    icon: CheckCheck,
    body: "We send on time, pace messages like a person would, track delivery and read receipts, and pause the queue if your phone goes offline.",
    visual: (
      <div className="max-w-md divide-y divide-line-soft rounded-lg border border-line bg-surface text-[12px]">
        {[
          { label: "Sent", time: "9:00:00 AM", tone: "text-ink-soft" },
          { label: "Delivered", time: "9:00:01 AM", tone: "text-brand" },
          { label: "Read", time: "9:04:12 AM", tone: "text-ink-soft" },
        ].map((r) => (
          <div key={r.label} className="flex items-center justify-between px-3 py-2">
            <span className={`inline-flex items-center gap-1.5 font-medium ${r.tone}`}>
              <Check className="size-3" strokeWidth={2.8} /> {r.label}
            </span>
            <span className="font-mono text-[10.5px] tabular text-ink-mute">{r.time}</span>
          </div>
        ))}
      </div>
    ),
  },
];

function FeaturePanel({
  icon,
  title,
  body,
  children,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col rounded-xl border border-line bg-surface p-6 shadow-card ${className ?? ""}`}>
      <div className="flex size-8 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft">{icon}</div>
      <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-ink-soft">{body}</p>
      <div className="mt-5">{children}</div>
    </div>
  );
}

function SafetyStep({
  time,
  title,
  body,
  warn,
  ok,
  last,
}: {
  time: string;
  title: string;
  body: string;
  warn?: boolean;
  ok?: boolean;
  last?: boolean;
}) {
  return (
    <li className="relative flex gap-3.5 pb-5 last:pb-0">
      {!last ? <span className="absolute left-[4px] top-4 h-full w-px bg-white/10" aria-hidden /> : null}
      <span
        className={`relative mt-[5px] size-[9px] shrink-0 rounded-full ${
          warn ? "bg-amber-400" : ok ? "bg-[#7ee2b8]" : "bg-white/30"
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] font-medium text-white">{title}</span>
          <span className="shrink-0 font-mono text-[10.5px] tabular text-white/35">{time}</span>
        </div>
        <p className="mt-0.5 text-[12px] leading-relaxed text-white/50">{body}</p>
      </div>
    </li>
  );
}
