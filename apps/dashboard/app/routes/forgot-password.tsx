import * as React from "react";
import { Link } from "react-router";
import { ArrowLeft, MailCheck } from "lucide-react";
import { AuthLayout } from "~/components/auth-layout";
import { Button, Field, Input } from "~/components/ui";
import { authClient } from "~/lib/auth";

export function meta() {
  return [{ title: "Forgot password — Fastpace" }];
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError("Enter the email address you signed up with.");
      return;
    }
    setLoading(true);
    try {
      const { error: authError } = await authClient.requestPasswordReset({
        email: clean,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (authError && (authError as { status?: number }).status && (authError as { status?: number }).status! >= 500) {
        setError("We couldn't send the email right now. Please try again in a moment.");
        return;
      }
      setSent(true);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email address and we’ll send you a secure link to choose a new one."
      side="plain"
      footer={
        <Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-brand underline-offset-4 hover:underline">
          <ArrowLeft className="size-3.5" /> Back to log in
        </Link>
      }
    >
      {sent ? (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <MailCheck className="size-6" />
          </div>
          <h2 className="mt-4 font-display text-[22px] font-semibold tracking-[-0.02em] text-ink">Check your inbox</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">
            If an account exists for <span className="font-semibold text-ink">{email.trim().toLowerCase()}</span>, a reset link is on
            its way. The link expires in one hour.
          </p>
          <p className="mt-3 text-[12.5px] leading-relaxed text-ink-mute">
            Nothing arrived after a minute? Check spam, or try again with the exact email you signed up with.
          </p>
          <Button variant="secondary" className="mt-5 w-full" onClick={() => setSent(false)}>
            Use a different email
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error ? (
            <div className="rounded-xl border border-[#f3c9c4] bg-danger-soft px-4 py-3 text-[13px] font-semibold text-[#8f1c13]" role="alert">
              {error}
            </div>
          ) : null}
          <Field label="Email address" htmlFor="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@business.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {loading ? "Sending link…" : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
