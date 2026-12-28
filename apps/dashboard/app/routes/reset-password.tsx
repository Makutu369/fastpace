import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { AuthLayout, PasswordInput } from "~/components/auth-layout";
import { Button, Field } from "~/components/ui";
import { authClient, authErrorMessage } from "~/lib/auth";

export function meta() {
  return [{ title: "Choose a new password — Fastpace" }];
}

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [done, setDone] = React.useState(false);

  React.useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => navigate("/login?reset=1", { replace: true }), 1400);
    return () => clearTimeout(t);
  }, [done, navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }
    if (password !== confirm) {
      setError("Those passwords don’t match. Type them again carefully.");
      return;
    }
    setLoading(true);
    try {
      const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
      if (authError) {
        const message = authErrorMessage(authError, "This reset link is invalid or has expired.");
        setError(message);
        return;
      }
      setDone(true);
    } catch (err) {
      setError(authErrorMessage(err, "We couldn't reset your password. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  }

  const invalidLink = !token;

  return (
    <AuthLayout
      title={done ? "Password updated." : "Choose a new password."}
      subtitle={
        done
          ? "You can now log in with your new password. Taking you to the login page…"
          : "Make it something you haven’t used before. At least 8 characters."
      }
      side="plain"
      footer={
        <Link to="/login" className="font-semibold text-brand underline-offset-4 hover:underline">
          Back to log in
        </Link>
      }
    >
      {done ? (
        <div className="rounded-2xl border border-[#c5e5d3] bg-[#e8f4ed] p-6 text-center">
          <CheckCircle2 className="mx-auto size-9 text-[#1f8a5b]" />
          <p className="mt-3 text-[14px] font-medium text-[#17603f]">
            Your password has been changed.{" "}
            <Link to="/login?reset=1" className="font-semibold underline underline-offset-2">
              Log in now
            </Link>
          </p>
        </div>
      ) : invalidLink ? (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
            <AlertCircle className="size-6" />
          </div>
          <h2 className="mt-4 text-[16px] font-semibold text-ink">This reset link is incomplete</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            Open the link from your email again, or request a fresh one — they expire after an hour.
          </p>
          <Link to="/forgot-password" className="mt-5 inline-block text-[13.5px] font-semibold text-brand underline underline-offset-4">
            Request a new link
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error ? (
            <div className="rounded-xl border border-[#f3c9c4] bg-danger-soft px-4 py-3 text-[13px] text-[#8f1c13]" role="alert">
              <div className="font-semibold">{error}</div>
              {/invalid|expired/i.test(error) ? (
                <Link to="/forgot-password" className="mt-1 inline-block font-semibold underline underline-offset-2">
                  Request a new reset link
                </Link>
              ) : null}
            </div>
          ) : null}
          <Field label="New password" htmlFor="password">
            <PasswordInput
              id="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
              autoFocus
            />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm">
            <PasswordInput
              id="confirm"
              autoComplete="new-password"
              placeholder="Type it once more"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={8}
              required
            />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {loading ? "Saving…" : "Save new password"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
