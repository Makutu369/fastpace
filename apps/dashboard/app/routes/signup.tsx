import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AlertCircle, MailCheck } from "lucide-react";
import { AuthLayout, PasswordInput, sanitizeRedirect } from "~/components/auth-layout";
import { Button, Field, Input } from "~/components/ui";
import { authClient, authErrorMessage } from "~/lib/auth";

export function meta() {
  return [{ title: "Create your account — Fastpace" }];
}

export default function SignupPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const redirectTo = sanitizeRedirect(searchParams.get("redirect"));
  const plan = searchParams.get("plan");

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [awaitingVerification, setAwaitingVerification] = React.useState(false);
  const [checking, setChecking] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    authClient
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        if (data?.session) navigate(redirectTo, { replace: true });
        else setChecking(false);
      })
      .catch(() => {
        if (alive) setChecking(false);
      });
    return () => {
      alive = false;
    };
  }, [navigate, redirectTo]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setError("Tell us your name so we can personalise your workspace.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setLoading(true);
    try {
      const { error: authError } = await authClient.signUp.email({
        name: cleanName,
        email: cleanEmail,
        password,
      });
      if (authError) {
        const message = authErrorMessage(authError, "We couldn't create your account. Please try again.");
        if (/exist/i.test(message)) {
          setError("An account with this email already exists. Log in instead.");
        } else {
          setError(message);
        }
        return;
      }
      const { data } = await authClient.getSession();
      if (data?.session) {
        const target = plan && plan !== "free" ? `/app/billing?plan=${encodeURIComponent(plan)}` : redirectTo;
        navigate(target, { replace: true });
      } else {
        setAwaitingVerification(true);
      }
    } catch (err) {
      setError(authErrorMessage(err, "We couldn't create your account. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  }

  const loginHref = `/login${searchParams.get("redirect") ? `?redirect=${encodeURIComponent(redirectTo)}` : ""}`;

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <span className="size-6 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
      </div>
    );
  }

  if (awaitingVerification) {
    return (
      <AuthLayout
        title="Check your inbox."
        subtitle="We sent you a confirmation link to finish setting up your account."
        side="plain"
        footer={
          <Link to="/login" className="font-semibold text-brand underline-offset-4 hover:underline">
            Back to log in
          </Link>
        }
      >
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <MailCheck className="size-6" />
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-soft">
            Open the email we sent to <span className="font-semibold text-ink">{email.trim().toLowerCase()}</span> and tap the
            confirmation button. Then log in to finish setting up your workspace.
          </p>
          <Button className="mt-5 w-full" onClick={() => navigate("/login")}>
            Go to log in
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Start scheduling in minutes."
      subtitle="Create your workspace, link your WhatsApp number by QR, and schedule your first message — free for 50 messages a month."
      side="plain"
      footer={
        <>
          Already have an account?{" "}
          <Link to={loginHref} className="font-semibold text-brand underline-offset-4 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {plan && plan !== "free" ? (
          <div className="rounded-xl border border-[#c5e5d3] bg-[#e8f4ed] px-4 py-2.5 text-[12.5px] font-medium text-[#17603f]">
            You picked the <span className="font-bold capitalize">{plan}</span> plan. You can review it after creating your workspace.
          </div>
        ) : null}
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#f3c9c4] bg-danger-soft px-4 py-3 text-[13px] text-[#8f1c13]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{error}</div>
              {/already exists/i.test(error) ? (
                <Link to={loginHref} className="mt-1 inline-block font-semibold underline underline-offset-2">
                  Log in to your account
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}

        <Field label="Your name" htmlFor="name">
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="e.g. Adaeze Okafor"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
          />
        </Field>

        <Field label="Email address" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@business.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>

        <Field label="Password" htmlFor="password" hint="At least 8 characters. Use a mix you don’t use elsewhere.">
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            placeholder="Create a password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
        </Field>

        <p className="text-[12px] leading-relaxed text-ink-mute">
          By creating an account you agree to message only people who expect to hear from your business, and to honour opt-outs.
        </p>

        <Button type="submit" size="lg" className="mt-1 w-full" loading={loading}>
          {loading ? "Creating your workspace…" : "Create my workspace"}
        </Button>
      </form>
    </AuthLayout>
  );
}
