import * as React from "react";
import {
  AlertCircle,
  Ban,
  Check,
  CheckCheck,
  CircleCheck,
  Clock3,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Mic,
  Paperclip,
  Pause,
  PauseCircle,
  Play,
  RotateCcw,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Upload,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { Button } from "./shadcn/button";

/* ============================================================================
 * Shared motion & visibility hooks
 * ============================================================================ */

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return reduced;
}

function useInViewport<T extends HTMLElement>(ref: React.RefObject<T | null>, threshold = 0.15) {
  const [inView, setInView] = React.useState(true);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);

  return inView;
}

function usePageVisible() {
  const [visible, setVisible] = React.useState(true);

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const onVis = () => setVisible(document.visibilityState === "visible");
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  return visible;
}

function useCardPlayback<T extends HTMLElement>(ref: React.RefObject<T | null>) {
  const reduced = usePrefersReducedMotion();
  const inView = useInViewport(ref);
  const pageVisible = usePageVisible();
  const [userPaused, setUserPaused] = React.useState(false);
  const playing = !reduced && inView && pageVisible && !userPaused;

  return {
    playing,
    reduced,
    userPaused,
    togglePaused: React.useCallback(() => setUserPaused((p) => !p), []),
  };
}

/* ============================================================================
 * Shared monochrome feature card frame (no gradients, generous rounding)
 * ============================================================================ */

function PauseControl({
  paused,
  onToggle,
  hidden,
  label,
}: {
  paused: boolean;
  onToggle: () => void;
  hidden?: boolean;
  label: string;
}) {
  if (hidden) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      onClick={onToggle}
      aria-label={paused ? `Play ${label} preview` : `Pause ${label} preview`}
      title={paused ? "Play animation" : "Pause animation"}
      className="size-8 shrink-0 rounded-full border border-white/[0.12] bg-white/[0.05] p-0 text-ink-soft hover:border-white/25 hover:bg-white/[0.1] hover:text-white"
    >
      {paused ? <Play className="size-3.5 translate-x-[0.5px] fill-current" /> : <Pause className="size-3.5 fill-current" />}
    </Button>
  );
}

function FeatureCardShell({
  ref,
  icon,
  title,
  body,
  paused,
  onTogglePause,
  hidePause,
  pauseLabel,
  wide,
  statusPill,
  children,
}: {
  ref: React.RefObject<HTMLDivElement | null>;
  icon: React.ReactNode;
  title: string;
  body: string;
  paused: boolean;
  onTogglePause: () => void;
  hidePause?: boolean;
  pauseLabel: string;
  wide?: boolean;
  statusPill?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article
      ref={ref}
      className={cn(
        "flex flex-col overflow-hidden rounded-[32px] bg-[#151517]",
        wide && "md:col-span-2",
      )}
    >
      <div className="px-6 pt-6 sm:px-7 sm:pt-7">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] text-white [&>svg]:size-4">
              {icon}
            </span>
            {statusPill}
          </div>
          <PauseControl paused={paused} onToggle={onTogglePause} hidden={hidePause} label={pauseLabel} />
        </div>

        <h3
          className={cn(
            "mt-5 font-display font-bold leading-[1.15] tracking-[-0.025em] text-white",
            wide ? "text-[24px] sm:text-[26px]" : "text-[22px] sm:text-[23px]",
          )}
        >
          {title}
        </h3>
        <p className={cn("mt-2 text-[15.5px] leading-[1.52] text-ink-soft", wide ? "max-w-xl" : "max-w-[42ch]")}>
          {body}
        </p>
      </div>

      {/* Flat monochrome stage holding the rounded PaceSend product UI */}
      <div className="mt-6 flex flex-1 px-3 pb-3 sm:px-4 sm:pb-4">
        <div className="flex flex-1 flex-col overflow-hidden rounded-[24px] bg-[#0e0e10] p-3 sm:p-3.5">
          {children}
        </div>
      </div>
    </article>
  );
}

/* ============================================================================
 * 1. Live Pacing Queue & Number Gap Engine (wide hero card)
 * ============================================================================ */

const PACING_QUEUE = [
  { id: "m1", name: "Ada Obi", msg: "Order #1042 is ready for pickup today.", initials: "AO" },
  { id: "m2", name: "Tunde Bello", msg: "Receipt attached — thanks for ordering!", file: "invoice-1042.pdf", initials: "TB" },
  { id: "m3", name: "Chioma Eze", msg: "Reminder: fitting appointment at 2:00 PM.", initials: "CE" },
  { id: "m4", name: "Kemi Yusuf", msg: "Your rider is 10 minutes away.", initials: "KY" },
];

const PACING_GAPS = [
  { seconds: 3, demoMs: 2600 },
  { seconds: 5, demoMs: 3300 },
  { seconds: 10, demoMs: 4100 },
] as const;

export function PacingFeatureCard() {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const { playing, reduced, userPaused, togglePaused } = useCardPlayback(cardRef);

  const [gapSeconds, setGapSeconds] = React.useState<3 | 5 | 10>(3);
  const [activeIdx, setActiveIdx] = React.useState(1);
  const [rowPhase, setRowPhase] = React.useState<"sending" | "sent">("sent");
  const [cycleKey, setCycleKey] = React.useState(0);

  const gapConfig = PACING_GAPS.find((g) => g.seconds === gapSeconds) ?? PACING_GAPS[0];

  React.useEffect(() => {
    if (!playing) return;
    setRowPhase("sending");

    const sentTimer = window.setTimeout(() => {
      setRowPhase("sent");
    }, Math.round(gapConfig.demoMs * 0.42));

    const nextTimer = window.setTimeout(() => {
      setActiveIdx((i) => (i + 1) % PACING_QUEUE.length);
      setCycleKey((k) => k + 1);
    }, gapConfig.demoMs);

    return () => {
      window.clearTimeout(sentTimer);
      window.clearTimeout(nextTimer);
    };
  }, [playing, activeIdx, gapConfig.demoMs, gapSeconds]);

  const effectiveIdx = reduced ? 1 : activeIdx;
  const effectivePhase = reduced ? "sent" : rowPhase;
  const sentCount = 12 + effectiveIdx + (effectivePhase === "sent" ? 1 : 0);
  const upcomingCount = Math.max(0, PACING_QUEUE.length - effectiveIdx - (effectivePhase === "sent" ? 1 : 0));
  const currentMsg = PACING_QUEUE[effectiveIdx];

  return (
    <FeatureCardShell
      ref={cardRef}
      wide
      icon={<Clock3 />}
      title="Sending that behaves like a careful human"
      body="PaceSend dispatches one message at a time from each linked phone, spacing every send by the gap you set so your number stays healthy."
      paused={userPaused}
      onTogglePause={togglePaused}
      hidePause={reduced}
      pauseLabel="sending"
      statusPill={
        <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-medium text-ink-soft">
          <span className="relative flex size-1.5">
            {playing ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-lime opacity-70" /> : null}
            <span className="relative inline-flex size-1.5 rounded-full bg-lime" />
          </span>
          {gapSeconds}s gap active
        </span>
      }
    >
      <div className="flex flex-1 flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#141416]">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.07] bg-[#1a1a1d] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-[13px] font-semibold text-white">Messages</span>
            <span className="hidden h-3.5 w-px bg-white/12 sm:block" aria-hidden />
            <span className="inline-flex items-center gap-1.5 truncate text-[11.5px] text-ink-soft">
              <Smartphone className="size-3 shrink-0 text-ink-mute" />
              Sales line
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] font-medium text-ink-mute sm:inline">Pacing gap</span>
            <div
              role="group"
              aria-label="Message pacing gap"
              className="inline-flex rounded-full border border-white/[0.08] bg-[#0e0e10] p-0.5"
            >
              {PACING_GAPS.map((opt) => {
                const selected = opt.seconds === gapSeconds;
                return (
                  <Button
                    key={opt.seconds}
                    type="button"
                    variant={selected ? "light" : "ghost"}
                    onClick={() => {
                      setGapSeconds(opt.seconds);
                      setCycleKey((k) => k + 1);
                    }}
                    className={cn(
                      "h-auto rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular transition-colors duration-150",
                      !selected && "text-ink-mute hover:bg-transparent hover:text-white",
                    )}
                  >
                    {opt.seconds}s
                  </Button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Cadence ruler */}
        <div className="border-b border-white/[0.07] bg-[#161619] px-4 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-mono font-semibold text-white tabular">
                {effectivePhase === "sending" ? `Sending ${effectiveIdx + 1} of ${PACING_QUEUE.length}` : `Waiting ${gapSeconds}s gap`}
              </span>
              <span className="hidden truncate text-ink-mute sm:inline">
                · {upcomingCount} upcoming · <span className="text-lime">{sentCount} sent</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] tabular">
              {PACING_QUEUE.map((row, idx) => (
                <span
                  key={row.id}
                  className={cn(
                    "transition-colors duration-200",
                    idx < effectiveIdx || (idx === effectiveIdx && effectivePhase === "sent")
                      ? "text-lime"
                      : idx === effectiveIdx
                        ? "font-semibold text-pink"
                        : "text-white/30",
                  )}
                >
                  +{idx * gapSeconds}s
                </span>
              ))}
            </div>
          </div>

          <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              key={`${cycleKey}-${gapSeconds}-${playing ? "play" : "pause"}`}
              className={cn(
                "h-full w-full origin-left rounded-full",
                effectivePhase === "sent" ? "bg-lime" : "bg-brand",
              )}
              style={
                playing
                  ? { animation: `fp-progress-x ${gapConfig.demoMs}ms linear both` }
                  : { transform: `scaleX(${(effectiveIdx + 1) / PACING_QUEUE.length})` }
              }
            />
          </div>
        </div>

        {/* Queue list + live dispatch preview */}
        <div className="grid flex-1 sm:grid-cols-[1.35fr_0.9fr]">
          <ul className="divide-y divide-white/[0.06] sm:border-r sm:border-white/[0.07]">
            {PACING_QUEUE.map((row, idx) => {
              const isPast = idx < effectiveIdx;
              const isCurrent = idx === effectiveIdx;
              const isSent = isPast || (isCurrent && effectivePhase === "sent");
              const isSending = isCurrent && effectivePhase === "sending";

              return (
                <li
                  key={row.id}
                  onClick={() => {
                    setActiveIdx(idx);
                    setRowPhase("sent");
                    setCycleKey((k) => k + 1);
                  }}
                  className={cn(
                    "relative flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors duration-200",
                    isCurrent ? "bg-white/[0.05]" : "hover:bg-white/[0.025]",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-y-2.5 left-0 w-[3px] origin-center rounded-full transition-all duration-200",
                      isCurrent ? (isSent ? "scale-y-100 bg-lime" : "scale-y-100 bg-pink") : "scale-y-0 bg-transparent",
                    )}
                  />

                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold transition-colors duration-200",
                      isCurrent ? "bg-white text-[#0e0e0e]" : "bg-white/[0.09] text-white",
                    )}
                  >
                    {row.initials}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-white">{row.name}</span>
                      <span className="hidden truncate font-mono text-[11px] text-ink-mute lg:inline">
                        +{idx * gapSeconds}s
                      </span>
                    </div>
                    <p className="truncate text-[12px] text-ink-soft/80">{row.msg}</p>
                  </div>

                  <div className="shrink-0">
                    {isSent ? (
                      <span
                        key={`${row.id}-sent`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-soft"
                        style={isCurrent && !reduced ? { animation: "fp-tick-pop 0.28s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                      >
                        <CheckCheck className="size-3 text-lime" strokeWidth={2.2} /> Sent
                      </span>
                    ) : isSending ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-soft">
                        <LoaderCircle className="size-3 animate-spin text-pink" strokeWidth={2.2} />
                        Sending
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-mute">
                        <Clock3 className="size-3" strokeWidth={2.2} />
                        Scheduled
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Monochrome outbound dispatch pane */}
          <div className="hidden flex-col justify-between bg-[#111113] p-3.5 sm:flex">
            <div>
              <div className="flex items-center justify-between text-[11px] text-ink-mute">
                <span className="inline-flex items-center gap-1.5 font-medium text-white">
                  <Send className="size-3 text-ink-soft" /> Live dispatch
                </span>
                <span className="font-mono tabular text-white">
                  09:00:{String(effectiveIdx * gapSeconds).padStart(2, "0")}
                </span>
              </div>

              <div
                key={`${currentMsg.id}-${cycleKey}`}
                className="mt-3 rounded-2xl border border-white/[0.08] bg-[#1c1c20] p-3"
                style={!reduced ? { animation: "fp-send-glide 0.42s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
              >
                <div className="text-[11px] font-semibold text-ink-soft">To {currentMsg.name}</div>
                <p className="mt-1 text-[12px] leading-snug text-white">{currentMsg.msg}</p>
                {currentMsg.file ? (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-ink-soft">
                    <FileText className="size-3 text-ink-mute" />
                    {currentMsg.file}
                  </div>
                ) : null}
                <div className="mt-1.5 flex items-center justify-end gap-1 font-mono text-[10.5px] text-ink-mute">
                  <span>09:00</span>
                  {effectivePhase === "sent" ? (
                    <CheckCheck
                      key="double"
                      className="size-3.5 text-brand-bright"
                      style={!reduced ? { animation: "fp-tick-pop 0.28s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                    />
                  ) : (
                    <Check className="size-3.5 text-ink-mute" />
                  )}
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-3 text-[11px]">
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
                <div className="text-ink-mute">Rate limit</div>
                <div className="mt-0.5 font-mono text-[12.5px] font-bold text-white tabular">
                  {Math.round(60 / gapSeconds)} / min
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
                <div className="text-ink-mute">Duplicates</div>
                <div className="mt-0.5 font-mono text-[12.5px] font-bold text-lime">Guarded</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </FeatureCardShell>
  );
}

/* ============================================================================
 * 2. Attachments Composer -> Upload Progress -> Monochrome Bubble Preview
 * ============================================================================ */

type AttachmentKind = "pdf" | "image" | "audio";

const ATTACHMENTS: Array<{
  id: AttachmentKind;
  label: string;
  size: string;
  badge: string;
  caption: string;
  icon: typeof FileText;
}> = [
  {
    id: "pdf",
    label: "invoice-1042.pdf",
    size: "1.4 MB",
    badge: "PDF",
    caption: "Here's your receipt for order #1042.",
    icon: FileText,
  },
  {
    id: "image",
    label: "weekend-menu.jpg",
    size: "2.1 MB",
    badge: "Photo",
    caption: "Weekend menu is live — reply to reserve.",
    icon: ImageIcon,
  },
  {
    id: "audio",
    label: "voice-note.ogg",
    size: "0:18",
    badge: "Voice",
    caption: "Quick note confirming tomorrow's delivery.",
    icon: Mic,
  },
];

const WAVEFORM_BARS = [0.42, 0.78, 0.56, 0.96, 0.7, 0.44, 0.88, 0.62, 1.0, 0.52, 0.82, 0.68, 0.92, 0.48, 0.74, 0.58, 0.84, 0.46];

export function AttachmentsFeatureCard() {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const { playing, reduced, userPaused, togglePaused } = useCardPlayback(cardRef);

  const [idx, setIdx] = React.useState(0);
  const [stage, setStage] = React.useState<0 | 1 | 2>(2);
  const [audioTick, setAudioTick] = React.useState(7);

  React.useEffect(() => {
    if (!playing) return;
    setStage(0);
    const t1 = window.setTimeout(() => setStage(1), 650);
    const t2 = window.setTimeout(() => setStage(2), 1450);
    const t3 = window.setTimeout(() => {
      setIdx((i) => (i + 1) % ATTACHMENTS.length);
    }, 3900);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [playing, idx]);

  React.useEffect(() => {
    const current = ATTACHMENTS[idx];
    if (!playing || current.id !== "audio" || stage !== 2) return;
    setAudioTick(1);
    const id = window.setInterval(() => {
      setAudioTick((t) => (t >= 18 ? 1 : t + 1));
    }, 240);
    return () => window.clearInterval(id);
  }, [playing, idx, stage]);

  const current = ATTACHMENTS[idx];
  const effectiveStage = reduced ? 2 : stage;
  const Icon = current.icon;

  return (
    <FeatureCardShell
      ref={cardRef}
      icon={<Paperclip />}
      title="Text, plus one attachment"
      body="Drop in a PDF receipt, photo, video or voice clip up to 20 MB with any scheduled message."
      paused={userPaused}
      onTogglePause={togglePaused}
      hidePause={reduced}
      pauseLabel="attachments"
      statusPill={<span className="font-mono text-[11px] text-ink-mute">Max 20 MB</span>}
    >
      <div className="flex flex-1 flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#141416]">
        {/* Format selector tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#1a1a1d] px-3 py-2">
          <div className="flex items-center gap-0.5 rounded-full bg-[#0e0e10] p-0.5">
            {ATTACHMENTS.map((item, i) => {
              const active = i === idx;
              return (
                <Button
                  key={item.id}
                  type="button"
                  variant={active ? "light" : "ghost"}
                  onClick={() => {
                    setIdx(i);
                    setStage(2);
                  }}
                  className={cn(
                    "h-auto gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150",
                    !active && "text-ink-mute hover:bg-transparent hover:text-white",
                  )}
                >
                  <item.icon className="size-3" />
                  {item.badge}
                </Button>
              );
            })}
          </div>
          <span
            className={cn(
              "font-mono text-[10.5px] font-medium transition-colors",
              effectiveStage === 2 ? "text-lime" : "text-brand-bright",
            )}
          >
            {effectiveStage === 0 ? "Dropping…" : effectiveStage === 1 ? "Uploading" : "Ready"}
          </span>
        </div>

        {/* Upload dropzone */}
        <div className="border-b border-white/[0.07] bg-[#161619] px-3 py-2.5">
          <div
            className={cn(
              "overflow-hidden rounded-2xl border border-dashed px-3 py-2 transition-colors duration-200",
              effectiveStage === 0
                ? "border-brand-bright/70 bg-brand-soft"
                : effectiveStage === 1
                  ? "border-white/30 bg-white/[0.05]"
                  : "border-white/[0.12] bg-white/[0.025]",
            )}
          >
            <div
              key={`${current.id}-${effectiveStage === 0 ? "drop" : "stay"}`}
              className="flex items-center gap-2.5"
              style={effectiveStage === 0 && !reduced ? { animation: "fp-drop-in 0.42s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full",
                  effectiveStage === 2 ? "bg-lime/15 text-lime" : "bg-white/[0.1] text-white",
                )}
              >
                {effectiveStage === 1 ? <Upload className="size-3.5 animate-pulse" /> : <Icon className="size-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="truncate font-semibold text-white">{current.label}</span>
                  <span className="shrink-0 font-mono text-[10.5px] text-ink-mute">{current.size}</span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.1]">
                  <div
                    key={`${current.id}-${effectiveStage}`}
                    className={cn(
                      "h-full w-full origin-left rounded-full",
                      effectiveStage === 2 ? "bg-lime" : "bg-brand",
                    )}
                    style={
                      effectiveStage === 0
                        ? { transform: "scaleX(0.18)" }
                        : effectiveStage === 1 && !reduced
                          ? { animation: "fp-progress-x 760ms cubic-bezier(0.22,1,0.36,1) both" }
                          : { transform: "scaleX(1)" }
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Monochrome message preview bubble */}
        <div className="flex flex-1 flex-col justify-end bg-[#111113] p-3">
          <div
            key={current.id}
            className={cn(
              "rounded-2xl border border-white/[0.08] bg-[#1c1c20] p-3 text-white transition-[opacity,transform] duration-300",
              effectiveStage < 2 ? "scale-[0.985] opacity-60" : "scale-100 opacity-100",
            )}
            style={!reduced ? { animation: "fp-row-in 0.34s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
          >
            {current.id === "pdf" ? (
              <div className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-[#141416] p-2.5">
                <div className="flex h-12 w-10 shrink-0 flex-col justify-between rounded-xl bg-white p-1.5 text-[#0e0e0e]">
                  <div className="flex items-center justify-between">
                    <span className="h-1 w-3.5 rounded-full bg-[#0e0e0e]" />
                    <span className="text-[6.5px] font-black leading-none text-[#0e0e0e]">PDF</span>
                  </div>
                  <div className="space-y-1">
                    <span className="block h-[2.5px] w-full rounded-full bg-black/25" />
                    <span className="block h-[2.5px] w-4/5 rounded-full bg-black/20" />
                    <span className="block h-[2.5px] w-3/5 rounded-full bg-black/35" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-semibold text-white">invoice-1042.pdf</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-mute">
                    <span>Order #1042</span>
                    <span>·</span>
                    <span className="font-mono text-ink-soft">$48.00</span>
                  </div>
                </div>
              </div>
            ) : current.id === "image" ? (
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#242429] p-3">
                <div
                  className="flex items-end justify-between gap-2 origin-left"
                  style={playing ? { animation: "fp-menu-pan 3.2s ease-out forwards" } : undefined}
                >
                  <div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink-mute">
                      Ada&apos;s Kitchen
                    </div>
                    <div className="font-display text-[15px] font-bold leading-tight text-white">
                      Weekend Menu
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-soft">Jollof · Suya · Plantain</div>
                  </div>
                  <span className="shrink-0 rounded-[5px] bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#0e0e0e]">
                    10% off
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-[#141416] px-2.5 py-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[#0e0e0e]">
                  {playing && stage === 2 ? (
                    <Pause className="size-3.5 fill-current" />
                  ) : (
                    <Play className="size-3.5 translate-x-[0.5px] fill-current" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex h-5 items-center gap-[3px]">
                    {WAVEFORM_BARS.map((h, i) => {
                      const threshold = Math.round((audioTick / 18) * WAVEFORM_BARS.length);
                      const played = i < threshold;
                      return (
                        <span
                          key={i}
                          className={cn(
                            "h-full flex-1 origin-center rounded-full transition-colors duration-150",
                            played ? "bg-pink" : "bg-white/20",
                          )}
                          style={{
                            transform: `scaleY(${h})`,
                            animation: playing && stage === 2 ? `wave-bar 0.9s ease-in-out ${i * 0.05}s infinite` : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-ink-mute tabular">
                    <span>0:{String(audioTick).padStart(2, "0")}</span>
                    <span>0:18</span>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-2.5 flex items-end justify-between gap-2">
              <p className="text-[12px] leading-snug text-ink-soft">{current.caption}</p>
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-ink-mute">
                09:00
                <CheckCheck className="size-3 text-brand-bright" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </FeatureCardShell>
  );
}

/* ============================================================================
 * 3. Live Read Receipts & Failure Reason (History Detail Drawer)
 * ============================================================================ */

const RECEIPT_STEPS = [
  { key: "sent", label: "Sent", time: "09:00:00", detail: "Accepted by WhatsApp" },
  { key: "delivered", label: "Delivered", time: "09:00:01", detail: "Arrived on Ada's phone" },
  { key: "read", label: "Read", time: "09:04:12", detail: "Opened by Ada Obi" },
];

export function ReceiptsFeatureCard() {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const { playing, reduced, userPaused, togglePaused } = useCardPlayback(cardRef);

  const [mode, setMode] = React.useState<"delivered" | "failed">("delivered");
  const [stage, setStage] = React.useState<0 | 1 | 2>(2);
  const [loopCount, setLoopCount] = React.useState(0);

  React.useEffect(() => {
    if (!playing) return;

    if (mode === "failed") {
      const t = window.setTimeout(() => {
        setMode("delivered");
        setStage(0);
        setLoopCount((c) => c + 1);
      }, 2800);
      return () => window.clearTimeout(t);
    }

    const delay = stage === 2 ? 1900 : 1150;
    const t = window.setTimeout(() => {
      if (stage < 2) {
        setStage((s) => (s + 1) as 0 | 1 | 2);
      } else if (loopCount % 2 === 1) {
        setMode("failed");
      } else {
        setStage(0);
        setLoopCount((c) => c + 1);
      }
    }, delay);

    return () => window.clearTimeout(t);
  }, [playing, mode, stage, loopCount]);

  const effectiveStage = reduced ? 2 : stage;
  const isFailed = mode === "failed";
  const badgeText = isFailed ? "Failed" : effectiveStage === 0 ? "Sent" : effectiveStage === 1 ? "Delivered" : "Read";

  return (
    <FeatureCardShell
      ref={cardRef}
      icon={<CheckCheck />}
      title="Know what happened"
      body="Every send gets a live receipt timeline — sent, delivered, read — or the plain reason it failed."
      paused={userPaused}
      onTogglePause={togglePaused}
      hidePause={reduced}
      pauseLabel="delivery receipts"
      statusPill={
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-ink-soft">
          {isFailed ? (
            <AlertCircle className="size-3.5 text-danger" strokeWidth={2.2} />
          ) : effectiveStage === 2 ? (
            <CheckCheck className="size-3.5 text-brand-bright" strokeWidth={2.2} />
          ) : effectiveStage === 1 ? (
            <CheckCheck className="size-3.5 text-lime" strokeWidth={2.2} />
          ) : (
            <Check className="size-3.5 text-ink-mute" strokeWidth={2.2} />
          )}
          {badgeText}
        </span>
      }
    >
      <div className="flex flex-1 flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#141416]">
        {/* Header with interactive Delivered/Failed pills */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#1a1a1d] px-3 py-2">
          <span className="font-mono text-[11.5px] font-medium text-white">MSG-1042</span>
          <div className="inline-flex rounded-full bg-[#0e0e10] p-0.5">
            <Button
              type="button"
              variant={mode === "delivered" ? "light" : "ghost"}
              onClick={() => {
                setMode("delivered");
                setStage(2);
              }}
              className={cn(
                "h-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                mode !== "delivered" && "text-ink-mute hover:bg-transparent hover:text-white",
              )}
            >
              Delivered
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMode("failed")}
              className={cn(
                "h-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                mode === "failed"
                  ? "bg-danger-soft text-danger hover:bg-danger-soft hover:text-danger"
                  : "text-ink-mute hover:bg-transparent hover:text-white",
              )}
            >
              Failed
            </Button>
          </div>
        </div>

        {/* Monochrome message bubble with live tick morph */}
        <div className="border-b border-white/[0.07] bg-[#111113] px-3 py-3">
          <div className="ml-auto max-w-[92%] rounded-2xl border border-white/[0.08] bg-[#1c1c20] px-3.5 py-2.5 text-[12px] leading-snug text-white">
            Your order #1042 is packed and ready for pickup.
            <div className="mt-1 flex items-center justify-end gap-1 font-mono text-[10px] text-ink-mute">
              <span>09:00</span>
              {isFailed ? (
                <AlertCircle
                  key="fail-icon"
                  className="size-3.5 text-danger"
                  style={!reduced ? { animation: "fp-tick-pop 0.25s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                />
              ) : effectiveStage === 0 ? (
                <Check
                  key="single-tick"
                  className="size-3.5 text-ink-mute"
                  style={!reduced ? { animation: "fp-tick-pop 0.25s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                />
              ) : effectiveStage === 1 ? (
                <CheckCheck
                  key="double-delivered"
                  className="size-3.5 text-lime"
                  style={!reduced ? { animation: "fp-tick-pop 0.25s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                />
              ) : (
                <CheckCheck
                  key="double-read"
                  className="size-3.5 text-brand-bright"
                  style={!reduced ? { animation: "fp-tick-pop 0.3s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                />
              )}
            </div>
          </div>
        </div>

        {/* Receipt timeline or plain-reason error state */}
        <div className="flex flex-1 flex-col justify-center px-3.5 py-3">
          {isFailed ? (
            <div
              key="failed-detail"
              className="space-y-2.5"
              style={!reduced ? { animation: "fp-row-in 0.28s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
            >
              <div className="flex items-start gap-2.5 rounded-2xl border border-danger/30 bg-danger-soft p-3">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-white">Not on WhatsApp</div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-ink-soft">
                    +234 809 ••• 0014 has no WhatsApp account. Message paused — never retried blindly.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between px-1 font-mono text-[11px] text-ink-mute">
                <span>Attempt 1 of 1</span>
                <span>09:00:02</span>
              </div>
            </div>
          ) : (
            <div className="relative space-y-2.5">
              <span aria-hidden className="absolute bottom-3 left-[10px] top-3 w-px bg-white/[0.1]" />
              <span
                aria-hidden
                className={cn(
                  "absolute bottom-3 left-[10px] top-3 w-px origin-top transition-transform duration-500 ease-out",
                  effectiveStage === 2 ? "bg-brand-bright" : "bg-lime",
                )}
                style={{ transform: `scaleY(${effectiveStage === 0 ? 0.08 : effectiveStage === 1 ? 0.55 : 1})` }}
              />

              {RECEIPT_STEPS.map((step, i) => {
                const done = i <= effectiveStage;
                const active = i === effectiveStage;
                return (
                  <div
                    key={step.key}
                    className={cn(
                      "relative flex items-center justify-between gap-2 rounded-full pr-1.5 transition-opacity duration-300",
                      done ? "opacity-100" : "opacity-35",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "relative z-10 flex size-[21px] shrink-0 items-center justify-center rounded-full border transition-all duration-200",
                          i === 2 && done
                            ? "border-brand-bright/45 bg-[#1b1628] text-brand-bright"
                            : done
                              ? "border-lime/45 bg-[#14201c] text-lime"
                              : "border-white/[0.14] bg-[#141416] text-ink-mute",
                          active && "ring-2 ring-white/10",
                        )}
                      >
                        <Check className="size-3" strokeWidth={2.8} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold leading-tight text-white">{step.label}</div>
                        <div className="truncate text-[11px] text-ink-mute">{step.detail}</div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] tabular text-ink-mute">{step.time}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </FeatureCardShell>
  );
}

/* ============================================================================
 * 4. Opt-outs Before They Send (Inbound STOP -> Contact Flip -> Queue Cancel)
 * ============================================================================ */

const OPT_OUT_QUEUED = [
  { id: "q1", label: "Fri 6:00 PM · Menu reminder" },
  { id: "q2", label: "Sun 9:00 AM · Delivery promo" },
];

export function OptOutFeatureCard() {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const { playing, reduced, userPaused, togglePaused } = useCardPlayback(cardRef);
  const [phase, setPhase] = React.useState<0 | 1 | 2 | 3>(3);

  React.useEffect(() => {
    if (!playing) return;
    const durations = [1100, 950, 950, 2200];
    const t = window.setTimeout(() => {
      setPhase((p) => ((p + 1) % 4) as 0 | 1 | 2 | 3);
    }, durations[phase]);
    return () => window.clearTimeout(t);
  }, [playing, phase]);

  const p = reduced ? 3 : phase;
  const canceled = p >= 3;

  return (
    <FeatureCardShell
      ref={cardRef}
      icon={<ShieldCheck />}
      title="Opt-outs before they send"
      body="Replies like STOP or UNSUBSCRIBE immediately opt the contact out and cancel anything still queued."
      paused={userPaused}
      onTogglePause={togglePaused}
      hidePause={reduced}
      pauseLabel="opt-out protection"
      statusPill={
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-ink-soft transition-colors duration-200">
          {canceled ? (
            <ShieldAlert className="size-3.5 text-danger" strokeWidth={2.2} />
          ) : (
            <ShieldCheck className="size-3.5 text-lime" strokeWidth={2.2} />
          )}
          {canceled ? "Blocked · 2 canceled" : "Watching STOP"}
        </span>
      }
    >
      <div className="flex flex-1 flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#141416]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#1a1a1d] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-5.5 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-[9.5px] font-bold text-white">
              TB
            </span>
            <span className="truncate text-[12px] font-semibold text-white">Tunde Bello</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (canceled) {
                setPhase(0);
              } else if (playing) {
                setPhase(2);
              } else {
                setPhase(3);
              }
            }}
            className="h-auto shrink-0 gap-1 rounded-full border border-white/[0.12] bg-white/[0.05] px-2.5 py-0.5 text-[10.5px] font-semibold text-ink-soft hover:border-white/25 hover:bg-white/[0.1] hover:text-white"
          >
            {canceled ? (
              <>
                <RotateCcw className="size-2.5" /> Reset
              </>
            ) : (
              "Trigger STOP"
            )}
          </Button>
        </div>

        {/* Thread + signal + queue */}
        <div className="flex flex-1 flex-col justify-between p-3">
          <div className="space-y-1.5">
            <div className="ml-auto w-fit max-w-[92%] rounded-2xl border border-white/[0.08] bg-[#1c1c20] px-3 py-1.5 text-[11.5px] text-white">
              Weekend special: 10% off rice plates.
            </div>
            <div className="flex min-h-[28px] items-center">
              {p === 1 ? (
                <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#1f1f24] px-3 py-2">
                  {[0, 0.16, 0.32].map((delay, i) => (
                    <span
                      key={i}
                      className="size-1.5 rounded-full bg-ink-soft"
                      style={{ animation: `typing-bounce 0.9s ease-in-out ${delay}s infinite` }}
                    />
                  ))}
                </div>
              ) : p >= 2 ? (
                <div
                  key="stop-reply"
                  className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#222227] px-3 py-1 text-[12px] font-bold tracking-wider text-white"
                  style={!reduced ? { animation: "fp-row-in 0.25s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
                >
                  STOP
                  <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold tracking-normal text-danger">
                    <AlertCircle className="size-3" strokeWidth={2.2} /> Matched
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-ink-mute">Awaiting reply…</span>
              )}
            </div>
          </div>

          <div className="relative my-1.5 flex items-center justify-center">
            <div className="relative h-5 w-px overflow-hidden rounded-full bg-white/[0.12]">
              {p === 2 && !reduced ? (
                <span
                  className="absolute inset-x-[-1.5px] top-0 h-3 w-1 rounded-full bg-danger"
                  style={{ animation: "fp-signal-drop 0.65s ease-out infinite" }}
                />
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5 rounded-2xl border border-white/[0.07] bg-[#18181c] p-2.5">
            <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
              <span className="font-medium text-ink-mute">
                Messages <span className="font-mono text-white tabular">({canceled ? 0 : 2})</span>
              </span>
              <span
                key={canceled ? "optout" : "sub"}
                className={cn(
                  "inline-flex items-center gap-1 text-[10.5px] font-semibold transition-colors",
                  canceled ? "text-danger" : "text-lime",
                )}
                style={!reduced ? { animation: "fp-tick-pop 0.25s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
              >
                {canceled ? <ShieldAlert className="size-3" strokeWidth={2.2} /> : <Check className="size-3" strokeWidth={2.4} />}
                {canceled ? "Opted out" : "Subscribed"}
              </span>
            </div>

            {OPT_OUT_QUEUED.map((item, idx) => (
              <div
                key={item.id}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-full px-3 py-1.5 text-[11.5px] transition-colors duration-300",
                  canceled ? "bg-danger-soft text-danger" : "bg-white/[0.04] text-ink-soft",
                )}
              >
                <span className="relative truncate">
                  {item.label}
                  {canceled ? (
                    <span
                      key={`strike-${item.id}`}
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] origin-left rounded-full bg-danger"
                      style={
                        !reduced
                          ? { animation: `fp-strike-draw 0.34s cubic-bezier(0.22,1,0.36,1) ${idx * 100}ms both` }
                          : undefined
                      }
                    />
                  ) : null}
                </span>
                {canceled ? (
                  <Ban className="size-3 shrink-0 text-danger" />
                ) : (
                  <Clock3 className="size-3 shrink-0 text-ink-mute" />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </FeatureCardShell>
  );
}

/* ============================================================================
 * 5. Team & Permissions (Monochrome Roster + Brand Toggle Switches + Audit)
 * ============================================================================ */

type TeamRole = "Owner" | "Admin" | "Member";

const TEAM_MEMBERS: Array<{
  name: string;
  role: TeamRole;
  initials: string;
  online: boolean;
  audit: string;
  when: string;
  perms: [boolean, boolean, boolean, boolean];
}> = [
  {
    name: "Ada Obi",
    role: "Owner",
    initials: "AO",
    online: true,
    audit: "Updated pacing gap to 3s",
    when: "4m ago",
    perms: [true, true, true, true],
  },
  {
    name: "Tunde Bello",
    role: "Admin",
    initials: "TB",
    online: true,
    audit: "Scheduled 6 pickup reminders",
    when: "2m ago",
    perms: [true, true, true, false],
  },
  {
    name: "Chioma Eze",
    role: "Member",
    initials: "CE",
    online: false,
    audit: "Added 12 new contacts",
    when: "just now",
    perms: [true, true, false, false],
  },
];

const PERMISSION_LABELS = [
  "Schedule & messages",
  "Contacts & opt-outs",
  "Link WhatsApp numbers",
  "Billing & settings",
];

export function TeamFeatureCard() {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const { playing, reduced, userPaused, togglePaused } = useCardPlayback(cardRef);
  const [idx, setIdx] = React.useState(0);

  React.useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setIdx((i) => (i + 1) % TEAM_MEMBERS.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [playing]);

  const active = TEAM_MEMBERS[idx];

  return (
    <FeatureCardShell
      ref={cardRef}
      icon={<Users />}
      title="Built for a small team"
      body="Owners and admins manage numbers and billing; members schedule messages and check history."
      paused={userPaused}
      onTogglePause={togglePaused}
      hidePause={reduced}
      pauseLabel="team roles"
      statusPill={<span className="font-mono text-[11px] text-ink-mute">3 roles</span>}
    >
      <div className="flex flex-1 flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#141416]">
        {/* Monochrome member selector */}
        <div className="border-b border-white/[0.07] bg-[#1a1a1d] p-2">
          <div className="grid grid-cols-3 gap-1 rounded-full bg-[#0e0e10] p-1">
            {TEAM_MEMBERS.map((m, i) => {
              const selected = i === idx;
              return (
                <Button
                  key={m.name}
                  type="button"
                  variant={selected ? "light" : "ghost"}
                  onClick={() => setIdx(i)}
                  className={cn(
                    "h-auto flex items-center justify-center gap-1.5 rounded-full px-2 py-1.5 transition-colors duration-200",
                    !selected && "text-ink-mute hover:bg-white/[0.05] hover:text-white",
                  )}
                >
                  <div className="relative shrink-0">
                    <span
                      className={cn(
                        "flex size-5 items-center justify-center rounded-full text-[9px] font-bold",
                        selected ? "bg-[#0e0e0e] text-white" : "bg-white/[0.12] text-white",
                      )}
                    >
                      {m.initials}
                    </span>
                    {m.online ? (
                      <span
                        className={cn(
                          "absolute -bottom-0.5 -right-0.5 size-2 rounded-full border-[1.5px] bg-lime",
                          selected ? "border-white" : "border-[#0e0e10]",
                        )}
                      />
                    ) : null}
                  </div>
                  <span className="truncate text-[11px] font-semibold leading-none">{m.role}</span>
                </Button>
              );
            })}
          </div>
        </div>

        {/* Animated permission toggles */}
        <div className="flex-1 divide-y divide-white/[0.06] px-3.5 py-1">
          {PERMISSION_LABELS.map((label, pIdx) => {
            const on = active.perms[pIdx];
            return (
              <div key={label} className="flex items-center justify-between gap-2 py-2.5 text-[12px]">
                <span className={cn("truncate transition-colors duration-200", on ? "text-white" : "text-ink-mute/70")}>
                  {label}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors duration-200",
                    on ? "bg-brand" : "bg-white/[0.12]",
                  )}
                >
                  <span
                    className={cn(
                      "inline-block size-3.5 rounded-full bg-white transition-transform duration-200 ease-out",
                      on ? "translate-x-[15px]" : "translate-x-[2px]",
                    )}
                  />
                </span>
              </div>
            );
          })}
        </div>

        {/* Live audit log row */}
        <div className="border-t border-white/[0.07] bg-[#161619] px-3.5 py-2.5">
          <div
            key={active.name}
            className="flex items-center gap-2 text-[11px]"
            style={!reduced ? { animation: "fp-row-in 0.28s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
          >
            <span className="size-1.5 shrink-0 rounded-full bg-lime" />
            <span className="truncate text-ink-soft">
              <strong className="font-semibold text-white">{active.name.split(" ")[0]}</strong> {active.audit.toLowerCase()}
            </span>
            <span className="ml-auto shrink-0 font-mono text-[10px] text-ink-mute">{active.when}</span>
          </div>
        </div>
      </div>
    </FeatureCardShell>
  );
}

/* ============================================================================
 * Status & Groups
 * ============================================================================ */

export function StatusGroupsFeatureCard() {
  const cardRef = React.useRef<HTMLDivElement>(null);
  const { reduced, userPaused, togglePaused } = useCardPlayback(cardRef);

  return (
    <FeatureCardShell
      ref={cardRef}
      icon={<Radio />}
      title="Status and group posting"
      body="Post to WhatsApp Status or send into group chats on a schedule — along with contacts, opt-outs and team workflows."
      paused={userPaused}
      onTogglePause={togglePaused}
      hidePause={reduced}
      pauseLabel="status and groups"
      statusPill={<span className="font-mono text-[11px] text-ink-mute">Status + Groups</span>}
    >
      <div className="flex flex-1 flex-col gap-2.5 rounded-[20px] border border-white/[0.08] bg-[#141416] p-3">
        <div className="rounded-2xl border border-white/[0.07] bg-[#1a1a1d] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white">
              <span className="flex size-7 items-center justify-center rounded-full border border-white/15 bg-white/[0.06]">
                <Radio className="size-3.5" />
              </span>
              WhatsApp Status
            </span>
            <span className="font-mono text-[11px] text-lime">Posted · 24h</span>
          </div>
          <div className="mt-3 rounded-xl border border-dashed border-white/15 bg-[#0e0e10] px-3 py-2.5 text-[12.5px] text-ink-soft">
            Weekend offer — 20% off until Sunday. Tap to order.
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.07] bg-[#1a1a1d] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white">
              <span className="flex size-7 items-center justify-center rounded-full border border-white/15 bg-white/[0.06]">
                <Users className="size-3.5" />
              </span>
              Groups
            </span>
            <span className="font-mono text-[11px] text-ink-mute">3 scheduled</span>
          </div>
          <div className="mt-3 space-y-1.5">
            {["Customers · 128 members", "Delivery updates · 64 members"].map((g) => (
              <div key={g} className="flex items-center gap-2 rounded-lg bg-[#0e0e10] px-2.5 py-1.5 text-[12px] text-ink-soft">
                <CheckCheck className="size-3.5 shrink-0 text-ink-mute" />
                <span className="truncate">{g}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </FeatureCardShell>
  );
}

/* ============================================================================
 * 6. How-it-works mini product motion visuals (monochrome, flat, rounded)
 * ============================================================================ */

const QR_MATRIX = [
  1, 1, 1, 0, 1, 1, 1,
  1, 0, 1, 1, 1, 0, 1,
  1, 1, 1, 0, 1, 1, 1,
  0, 1, 0, 1, 0, 1, 0,
  1, 1, 1, 1, 1, 0, 1,
  1, 0, 1, 0, 0, 1, 1,
  1, 1, 1, 1, 1, 1, 0,
];

export function StepLinkVisual() {
  const ref = React.useRef<HTMLDivElement>(null);
  const { playing, reduced } = useCardPlayback(ref);
  const [connected, setConnected] = React.useState(true);

  React.useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => {
      setConnected((c) => !c);
    }, connected ? 2600 : 1900);
    return () => window.clearTimeout(id);
  }, [playing, connected]);

  const isConnected = reduced ? true : connected;

  return (
    <div ref={ref} className="inline-flex max-w-full flex-wrap items-center gap-3 rounded-3xl border border-white/[0.08] bg-paper-deep p-2.5 pr-5">
      <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5">
        <div className="grid size-full grid-cols-7 grid-rows-7 gap-[1.5px]">
          {QR_MATRIX.map((cell, i) => (
            <span key={i} className={cell ? "rounded-[2px] bg-[#141416]" : "bg-transparent"} />
          ))}
        </div>
        {!isConnected && playing ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-1 top-0 h-[2.5px] rounded-full bg-pink"
            style={{ animation: "fp-scan 1.4s ease-in-out infinite" }}
          />
        ) : null}
        {isConnected ? (
          <span
            key="qr-ok"
            className="absolute inset-0 flex items-center justify-center bg-lime text-[#0e0e0e]"
            style={!reduced ? { animation: "fp-tick-pop 0.25s cubic-bezier(0.22,1,0.36,1) both" } : undefined}
          >
            <Check className="size-6" strokeWidth={3} />
          </span>
        ) : null}
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-white">
          {isConnected ? (
            <CircleCheck className="size-4 shrink-0 text-lime" strokeWidth={2.2} />
          ) : (
            <LoaderCircle className="size-4 shrink-0 animate-spin text-pink" strokeWidth={2.2} />
          )}
          {isConnected ? "+234 801 234 5678 connected" : "Scan with WhatsApp on phone…"}
        </div>
        <div className="mt-0.5 font-mono text-[11.5px] text-ink-mute">
          {isConnected ? "Ready to pace & dispatch" : "Linked Devices → Link a Device"}
        </div>
      </div>
    </div>
  );
}

const QUICK_TIMES = ["Tonight", "Tomorrow 9 AM", "Monday 9 AM"] as const;

export function StepComposeVisual() {
  const ref = React.useRef<HTMLDivElement>(null);
  const { playing, reduced } = useCardPlayback(ref);
  const [slotIdx, setSlotIdx] = React.useState(1);

  React.useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setSlotIdx((i) => (i + 1) % QUICK_TIMES.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [playing]);

  const activeIdx = reduced ? 1 : slotIdx;

  return (
    <div ref={ref} className="max-w-md rounded-3xl border border-white/[0.08] bg-paper-deep p-4">
      <p className="text-[14.5px] leading-relaxed text-white">
        Your order #1042 is ready for pickup today. Here&apos;s your receipt.
        {playing ? (
          <span
            aria-hidden
            className="ml-0.5 inline-block h-[14px] w-[1.5px] translate-y-[2px] rounded-full bg-pink"
            style={{ animation: "fp-caret 1s step-end infinite" }}
          />
        ) : null}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-soft">
          <FileText className="size-3.5 text-ink-mute" /> receipt.pdf
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {QUICK_TIMES.map((label, i) => (
            <Button
              key={label}
              type="button"
              variant={i === activeIdx ? "light" : "ghost"}
              onClick={() => setSlotIdx(i)}
              className={cn(
                "h-auto rounded-full px-2.5 py-1 font-mono text-[11px] font-medium transition-colors duration-150",
                i !== activeIdx && "bg-white/[0.05] text-ink-mute hover:bg-white/[0.1] hover:text-white",
              )}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

const PIPELINE_STEPS = [
  { label: "Scheduled", time: "08:59" },
  { label: "Paced", time: "+3s" },
  { label: "Sent", time: "09:00" },
  { label: "Read", time: "09:04" },
];

export function StepTrackVisual() {
  const ref = React.useRef<HTMLDivElement>(null);
  const { playing, reduced } = useCardPlayback(ref);
  const [step, setStep] = React.useState(3);

  React.useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % PIPELINE_STEPS.length);
    }, 1500);
    return () => window.clearInterval(id);
  }, [playing]);

  const active = reduced ? 3 : step;

  return (
    <div ref={ref} className="max-w-md rounded-3xl border border-white/[0.08] bg-paper-deep p-4">
      <div className="relative flex items-start justify-between">
        <span aria-hidden className="absolute left-3 right-3 top-[9px] h-[2px] rounded-full bg-white/10" />
        <span
          aria-hidden
          className={cn(
            "absolute left-3 right-3 top-[9px] h-[2px] origin-left rounded-full transition-transform duration-500 ease-out",
            active === 3 ? "bg-brand-bright" : "bg-lime",
          )}
          style={{ transform: `scaleX(${active / (PIPELINE_STEPS.length - 1)})` }}
        />

        {PIPELINE_STEPS.map((s, i) => {
          const done = i <= active;
          const current = i === active;
          return (
            <div key={s.label} className="relative z-10 flex flex-col items-center gap-1.5 text-center">
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full border transition-all duration-200",
                  i === 3 && done
                    ? "border-brand-bright/60 bg-[#1b1628] text-brand-bright"
                    : done
                      ? "border-lime/60 bg-[#14201c] text-lime"
                      : "border-white/15 bg-surface text-ink-mute",
                  current && "ring-2 ring-white/15",
                )}
              >
                <Check className="size-2.5" strokeWidth={3} />
              </span>
              <span className={cn("text-[12px] font-semibold leading-none", done ? "text-white" : "text-ink-mute")}>
                {s.label}
              </span>
              <span className="font-mono text-[10.5px] tabular text-ink-mute">{s.time}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. Safety Offline Recovery Simulator Card (monochrome, flat, rounded)
 * ============================================================================ */

const SAFETY_STEPS = [
  { time: "10:00", title: "Message is due", body: "“Your order is ready.”", tone: "neutral" as const },
  { time: "10:00", title: "Phone is offline", body: "Sending pauses. Nothing is lost or counted as sent.", tone: "warn" as const },
  { time: "10:06", title: "You reconnect", body: "Within the 10-minute window, so it resumes right away.", tone: "ok" as const },
  { time: "10:06", title: "Sent and tracked", body: "Delivery and read receipts flow back to history.", tone: "read" as const },
];

export function OfflineSafetyCard() {
  const ref = React.useRef<HTMLDivElement>(null);
  const { playing, reduced, userPaused, togglePaused } = useCardPlayback(ref);
  const [step, setStep] = React.useState(3);

  React.useEffect(() => {
    if (!playing) return;
    const delay = step === 3 ? 2200 : 1450;
    const t = window.setTimeout(() => {
      setStep((s) => (s + 1) % SAFETY_STEPS.length);
    }, delay);
    return () => window.clearTimeout(t);
  }, [playing, step]);

  const active = reduced ? 3 : step;
  const offline = active === 1;
  const resumed = active >= 2;

  return (
    <div ref={ref} className="rounded-[32px] border border-white/[0.08] bg-surface p-6 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[14px] font-medium text-ink-soft">
          {offline ? (
            <WifiOff className="size-4 text-warn" />
          ) : (
            <Wifi className={cn("size-4", resumed ? "text-lime" : "text-white")} />
          )}
          <span>If your phone goes offline</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-[12px] font-semibold transition-colors duration-200",
              offline ? "text-warn" : resumed ? "text-lime" : "text-ink-soft",
            )}
          >
            {offline ? (
              <PauseCircle className="size-3.5" strokeWidth={2.2} />
            ) : active < 2 ? (
              <Clock3 className="size-3.5" strokeWidth={2.2} />
            ) : (
              <CircleCheck className="size-3.5" strokeWidth={2.2} />
            )}
            {offline ? "Paused" : active === 2 ? "Resumed" : active === 3 ? "Delivered" : "Due"}
          </span>
          <PauseControl paused={userPaused} onToggle={togglePaused} hidden={reduced} label="offline recovery" />
        </div>
      </div>

      {/* Grace window meter */}
      <div className="mt-4 rounded-2xl border border-white/[0.07] bg-paper-deep px-4 py-3">
        <div className="flex items-center justify-between font-mono text-[11px]">
          <span className="text-ink-mute">10-minute grace window</span>
          <span className={cn("font-semibold tabular", offline ? "text-warn" : resumed ? "text-lime" : "text-white")}>
            {active === 0 ? "00:00 / 10:00" : active === 1 ? "03:18 / 10:00" : "06:00 / 10:00 · OK"}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className={cn(
              "h-full w-full origin-left rounded-full transition-transform duration-500 ease-out",
              offline ? "bg-warn" : resumed ? "bg-lime" : "bg-white",
            )}
            style={{
              transform: `scaleX(${active === 0 ? 0.04 : active === 1 ? 0.34 : 0.6})`,
            }}
          />
        </div>
      </div>

      {/* Vertical timeline (solid color rail, no gradients) */}
      <div className="relative mt-6">
        <span aria-hidden className="absolute bottom-3 left-[4.5px] top-3 w-px rounded-full bg-white/[0.1]" />
        <span
          aria-hidden
          className={cn(
            "absolute bottom-3 left-[4.5px] top-3 w-px origin-top rounded-full transition-transform duration-500 ease-out",
            offline ? "bg-warn" : active === 3 ? "bg-brand-bright" : resumed ? "bg-lime" : "bg-white",
          )}
          style={{ transform: `scaleY(${active / (SAFETY_STEPS.length - 1)})` }}
        />

        <ol className="relative space-y-5">
          {SAFETY_STEPS.map((s, idx) => {
            const done = idx <= active;
            const current = idx === active;
            return (
              <li
                key={s.title}
                onClick={() => setStep(idx)}
                className={cn(
                  "relative flex cursor-pointer gap-4 transition-opacity duration-300",
                  done ? "opacity-100" : "opacity-40 hover:opacity-75",
                )}
              >
                <span
                  className={cn(
                    "relative z-10 mt-[5px] size-[10px] shrink-0 rounded-full transition-transform duration-200",
                    s.tone === "warn"
                      ? "bg-warn"
                      : s.tone === "ok"
                        ? "bg-lime"
                        : s.tone === "read"
                          ? "bg-brand-bright"
                          : "bg-white",
                    current && "scale-125 ring-4 ring-white/10",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-display text-[15.5px] font-semibold text-white">{s.title}</span>
                    <span className="shrink-0 font-mono text-[12.5px] tabular text-ink-mute">{s.time}</span>
                  </div>
                  <p className="mt-0.5 text-[14px] leading-relaxed text-ink-soft">{s.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <p className="mt-5 border-t border-white/10 pt-4 text-[14px] leading-relaxed text-ink-mute">
        Still offline after 10 minutes? We mark it <span className="font-semibold text-white">not sent</span> so you can decide what happens next — no surprise messages hours late.
      </p>
    </div>
  );
}
