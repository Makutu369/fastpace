import { cn } from "~/lib/utils";

export function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "light" | "ink" }) {
  const bg =
    tone === "light"
      ? "bg-white text-[#612bd3] shadow-[0_0_24px_rgba(255,255,255,0.2)]"
      : tone === "ink"
        ? "bg-[#242323] border border-white/15 text-white"
        : "bg-brand text-white ring-1 ring-inset ring-white/20";

  const clockStroke = tone === "light" ? "#612bd3" : tone === "ink" ? "#242323" : "#4c27e1";

  return (
    <span
      className={cn("relative inline-flex size-9.5 shrink-0 items-center justify-center rounded-[10px]", bg, className)}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[22px]">
        <path
          d="M5.1 7.2A2.7 2.7 0 0 1 7.8 4.5h8.4a2.7 2.7 0 0 1 2.7 2.7v5.6a2.7 2.7 0 0 1-2.7 2.7h-4.3l-3.6 3.05a.4.4 0 0 1-.66-.3V15.5h-.14a2.7 2.7 0 0 1-2.7-2.7V7.2Z"
          fill="currentColor"
        />
        <path d="M12 7.7v2.15l1.85 1.1" stroke={clockStroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Logo({
  className,
  tone = "brand",
  showWord = true,
}: {
  className?: string;
  tone?: "brand" | "light" | "ink";
  showWord?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <LogoMark tone={tone} />
      {showWord ? (
        <span className="font-display text-[22px] font-extrabold leading-none tracking-[-0.04em] text-white">
          pacesend
        </span>
      ) : null}
    </span>
  );
}
