import { Link } from "react-router";
import { Logo } from "~/components/Logo";
import { buttonClasses } from "~/components/ui";

export function meta() {
  return [{ title: "Page not found — PaceSend" }];
}

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-paper px-5 py-12 sm:px-6 sm:py-16">
      <div className="relative w-full max-w-md text-center">
        <Link to="/" className="inline-flex justify-center" aria-label="PaceSend home">
          <Logo />
        </Link>
        <p className="mt-8 font-display text-[84px] font-extrabold leading-none tracking-[-0.05em] text-brand-bright sm:mt-10 sm:text-[108px]">
          404
        </p>
        <h1 className="-mt-2 font-display text-[29px] font-bold tracking-[-0.03em] text-white sm:text-[36px]">
          This page took the day off.
        </h1>
        <p className="mt-3 text-[17px] leading-relaxed text-ink-soft">
          The link may be old or mistyped. Your scheduled messages are still right where you left them.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Link to="/app" className={buttonClasses({ variant: "primary" })}>
            Go to dashboard
          </Link>
          <Link to="/" className={buttonClasses({ variant: "secondary" })}>
            Back to homepage
          </Link>
        </div>
      </div>
    </main>
  );
}
