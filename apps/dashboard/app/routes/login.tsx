import * as React from "react";
import { Link, redirect, useNavigate, useSearchParams, type LoaderFunctionArgs } from "react-router";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { AuthLayout, PasswordInput, sanitizeRedirect } from "~/components/auth-layout";
import { Alert, Button, Field, Input } from "~/components/ui";
import { authClient, authErrorMessage } from "~/lib/auth";
import { serverLoadMe } from "~/lib/server-api";

export async function loader({ request }: LoaderFunctionArgs) {
  const me = await serverLoadMe(request);
  if (me) {
    throw redirect(sanitizeRedirect(new URL(request.url).searchParams.get("redirect")));
  }
  return null;
}

export function meta() {
  return [{ title: "Log in — PaceSend" }];
}

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const redirectTo = sanitizeRedirect(searchParams.get("redirect"));
  const justReset = searchParams.get("reset") === "1";
  const [email, setEmail] = React.useState(searchParams.get("email") ?? "");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [resent, setResent] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setResent(false);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setLoading(true);
    try {
      const { error: authError } = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
        rememberMe: true,
      });
      if (authError) {
        const message = authErrorMessage(authError, "We couldn't sign you in. Check your details and try again.");
        setError(message);
        if (/verif/i.test(message) || (authError as { code?: string }).code === "EMAIL_NOT_VERIFIED") {
          setErrorCode("email_not_verified");
        }
        return;
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(authErrorMessage(err, "We couldn't sign you in. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  }

  async function resendVerification() {
    if (!email.trim()) {
      setError("Enter the email you signed up with first.");
      return;
    }
    setResending(true);
    try {
      const origin = window.location.origin;
      await authClient.sendVerificationEmail({
        email: email.trim().toLowerCase(),
        callbackURL: `${origin}${redirectTo}`,
      });
      setResent(true);
    } catch {
      setResent(true);
    } finally {
      setResending(false);
    }
  }

  const signupHref = `/signup${searchParams.get("redirect") ? `?redirect=${encodeURIComponent(redirectTo)}` : ""}`;

  return (
    <AuthLayout
      title="Welcome back."
      subtitle="Log in to see your messages, schedule new ones and check what’s been delivered."
      footer={
        <>
          New to PaceSend?{" "}
          <Link to={signupHref} className="font-semibold text-brand-bright underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {justReset ? (
          <Alert tone="success" title="Password updated">
            Sign in with your new password.
          </Alert>
        ) : null}
        {error ? (
          <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-[15px] text-[#fecaca]">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{error}</div>
                {errorCode === "email_not_verified" ? (
                  resent ? (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[#a7f3d0]">
                      <CheckCircle2 className="size-3.5" /> Confirmation email sent. Check your inbox.
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void resendVerification()}
                      loading={resending}
                      className="mt-1 h-7 rounded-full px-2 py-1 font-semibold text-ink-soft hover:bg-white/[0.06] hover:text-white"
                    >
                      {resending ? "Sending…" : "Resend confirmation email"}
                    </Button>
                  )
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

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
            autoFocus
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          action={
            <Link to="/forgot-password" className="text-[14.5px] font-semibold text-brand-bright underline-offset-4 hover:underline">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

        <Button type="submit" size="lg" className="mt-2 w-full" loading={loading}>
          {loading ? "Signing in…" : "Log in"}
        </Button>
      </form>
    </AuthLayout>
  );
}
