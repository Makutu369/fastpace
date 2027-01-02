import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { api, authClient, storeWorkspaceId, param, useResource, type InviteDetails, ApiError } from "./data";
import { Brand, Field, Problem, Loading, useAction } from "./ui";

function Invite({ path }: { path: string }) {
  const q = useResource<InviteDetails>("/invites/" + path.split("/").pop());
  const action = useAction();
  if (q.error instanceof ApiError && q.error.status === 401)
    return (
      <>
        <p>Sign in to view this invitation.</p>
        <Button asChild>
          <a className="btn primary" href={"/login?redirect=" + encodeURIComponent(path)}>
            Log in
          </a>
        </Button>
        <a href={"/signup?redirect=" + encodeURIComponent(path)}>Create an account</a>
      </>
    );
  if (!q.data) return q.error ? <Problem error={q.error} /> : <Loading />;
  const { invite: i } = q.data;
  return (
    <>
      <p>
        {i.inviterName} invited {i.email} to <strong>{i.workspaceName}</strong> as {i.role}.
      </p>
      {i.expired || i.accepted ? (
        <p>This link is no longer active.</p>
      ) : !i.emailMatches ? (
        <Button
          variant="outline"
          onClick={() =>
            action.run(async () => {
              await authClient.signOut();
              storeWorkspaceId(null);
              location.reload();
            })
          }
        >
          Switch account
        </Button>
      ) : (
        <Button
          className="primary"
          disabled={action.busy}
          onClick={() =>
            action.run(async () => {
              const result = await api<{ workspaceId: string }>(
                "/invites/" + path.split("/").pop() + "/accept",
                { method: "POST" },
              );
              storeWorkspaceId(result.workspaceId);
              location.assign("/app");
            })
          }
        >
          Accept invitation
        </Button>
      )}
      {action.feedback}
    </>
  );
}
export function Auth() {
  const path = useLocation().pathname;
  const signup = path === "/signup",
    forgot = path === "/forgot-password",
    reset = path === "/reset-password",
    invite = path.startsWith("/invite/");
  const [visible, set] = useState(false),
    [done, msg] = useState(""),
    [verification, verify] = useState("");
  const a = useAction(),
    redirect = param("redirect"),
    plan = param("plan");
  const next = /^\/(app|invite)(\/|\?|$)/.test(redirect)
    ? redirect
    : plan && plan !== "free"
      ? "/app/billing?plan=" + encodeURIComponent(plan)
      : "/app";
  const title = invite
    ? "Join a workspace"
    : signup
      ? "Create your account"
      : forgot
        ? "Forgot your password?"
        : reset
          ? "Set a new password"
          : "Welcome back";
  async function submit(form: FormData) {
    const email = String(form.get("email") || "").trim(),
      password = String(form.get("password") || ""),
      name = String(form.get("name") || "").trim();
    if (reset && !param("token")) throw new Error("This link is invalid. Request a new reset email.");
    const result = forgot
      ? await authClient.requestPasswordReset({ email, redirectTo: location.origin + "/reset-password" })
      : reset
        ? await authClient.resetPassword({ newPassword: password, token: param("token") })
        : signup
          ? await authClient.signUp.email({ name, email, password, callbackURL: next })
          : await authClient.signIn.email({ email, password, callbackURL: next });
    if (result.error) {
      if (result.error.code === "EMAIL_NOT_VERIFIED") verify(email);
      throw new Error(result.error.message || "Please check your details.");
    }
    if (forgot) return msg("If your account exists, a reset link is on its way.");
    if (reset) return msg("Password updated. Log in with your new password.");
    if (signup && !(await authClient.getSession()).data?.session) {
      verify(email);
      return msg("Check your inbox to verify your email.");
    }
    storeWorkspaceId(null);
    location.assign(next);
  }
  return (
    <main className="auth">
      <header>
        <Brand />
      </header>
      <section>
        <Card className="stack border-none bg-transparent shadow-none">
          <h1>{title}</h1>
          {invite ? (
            <Invite path={path} />
          ) : done ? (
            <p>{done}</p>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void a.run(() => submit(f));
              }}
            >
              {signup && (
                <Field title="Full name">
                  <Input name="name" autoComplete="name" minLength={2} required />
                </Field>
              )}
              {!reset && (
                <Field title="Email address">
                  <Input
                    name="email"
                    type="email"
                    placeholder="you@company.com"
                    autoComplete="email"
                    required
                  />
                </Field>
              )}
              {!forgot && (
                <Field title="Password">
                  <span className="password">
                    <Input
                      name="password"
                      type={visible ? "text" : "password"}
                      autoComplete={signup || reset ? "new-password" : "current-password"}
                      required
                      minLength={8}
                      placeholder={signup || reset ? "At least 8 characters" : ""}
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      type="button"
                      aria-label={visible ? "Hide password" : "Show password"}
                      onClick={() => set(!visible)}
                    >
                      {visible ? <EyeOff /> : <Eye />}
                    </Button>
                  </span>
                </Field>
              )}
              {path === "/login" && <Link to="/forgot-password">Forgot password?</Link>}
              <Button disabled={a.busy} className="primary">
                {a.busy
                  ? "Please wait…"
                  : signup
                    ? "Create account"
                    : forgot
                      ? "Email reset link"
                      : reset
                        ? "Update password"
                        : "Log in"}
                <ArrowRight />
              </Button>
            </form>
          )}
          {a.feedback}
          {verification && (
            <Button
              variant="outline"
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  const res = await authClient.sendVerificationEmail({
                    email: verification,
                    callbackURL: next,
                  });
                  if (res.error) throw new Error(res.error.message);
                }, "Verification email sent.")
              }
            >
              Resend verification
            </Button>
          )}
          {!invite && (
            <p>
              {path === "/login" ? "New to PaceSend? " : signup ? "Already have an account? " : ""}
              <a href={(path === "/login" ? "/signup" : "/login") + "?redirect=" + encodeURIComponent(next)}>
                {path === "/login" ? "Sign up free" : "Log in"}
              </a>
            </p>
          )}
          {(reset || forgot) && (
            <Link to="/forgot-password" onClick={() => msg("")}>
              Request another link
            </Link>
          )}
        </Card>
      </section>
    </main>
  );
}
