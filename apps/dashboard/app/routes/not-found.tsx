import { Link } from "react-router";
import { Logo } from "~/components/Logo";
import { buttonClasses } from "~/components/ui";

export function meta() {
  return [{ title: "Page not found — Fastpace" }];
}

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-md text-center">
        <Link to="/" className="inline-flex justify-center" aria-label="Fastpace home">
          <Logo />
        </Link>
        <p className="mt-10 font-display text-[84px] font-semibold leading-none tracking-[-0.04em] text-ink/10">404</p>
        <h1 className="-mt-4 font-display text-[32px] font-semibold tracking-[-0.02em] text-ink">This page took the day off.</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
          The link may be old or mistyped. Your scheduled messages are still right where you left them.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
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
