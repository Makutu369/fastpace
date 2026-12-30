import { cn } from "~/lib/utils";

export function LogoMark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "light" | "ink" }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9 shrink-0", className)} aria-hidden>
      <path fill={tone === "light" ? "#fff" : tone === "ink" ? "#11392e" : "#08785b"} d="M20 1.5C9.3 1.5 1 8.5 1 18.7c0 4.5 1.8 8.3 5 11.4L4.4 37a1.2 1.2 0 0 0 1.7 1.4l8.4-3.3c1.8.5 3.6.8 5.5.8 10.7 0 19-7 19-17.2S30.7 1.5 20 1.5Z"/>
  <path fill={tone === "light" ? "#08785b" : "#a3ffcf"} d="M10 21.5a1 1 0 0 1-.6-1.8L23.1 8.4c.8-.7 2 .2 1.6 1.1l-3.2 7H30a1 1 0 0 1 .6 1.8L16.9 29.6c-.8.7-2-.2-1.6-1.1l3.2-7Z"/>
    </svg>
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
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark tone={tone} />
      {showWord ? (
        <span className="font-display text-[24px] font-bold leading-none tracking-[-0.055em] text-ink">
          fastpace
        </span>
      ) : null}
    </span>
  );
}
