import * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowRight, AlertCircle, CheckCircle2, Clock3, LogOut, Mail } from "lucide-react";
import { Logo } from "~/components/Logo";
import { Alert, Badge, Button, Card, LoadingBlock, buttonClasses } from "~/components/ui";
import { api, errorMessage } from "~/lib/api";
import { authClient, storeWorkspaceId } from "~/lib/auth";
import type { InviteDetails } from "~/lib/types";

export function meta() {
  return [{ title: "Workspace invitation — Fastpace" }];
}

export default function InvitePage() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [checkingSession, setCheckingSession] = React.useState(true);
  const [signedIn, setSignedIn] = React.useState(false);
  const [details, setDetails] = React.useState<InviteDetails | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [accepting, setAccepting] = React.useState(false);
  const [acceptError, setAcceptError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    authClient
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        setSignedIn(!!data?.session);
        setCheckingSession(false);
      })
      .catch(() => {
        if (alive) {
          setSignedIn(false);
          setCheckingSession(false);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(() => {
    if (checkingSession || !signedIn) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setLoadError(null);
    api<InviteDetails>(`/invites/${encodeURIComponent(token)}`, { workspaceId: null })
      .then((res) => {
        if (alive) setDetails(res);
      })
      .catch((err) => {
        if (alive) setLoadError(errorMessage(err, "This invitation link is not valid."));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [checkingSession, signedIn, token]);

  async function accept() {
    setAcceptError(null);
    setAccepting(true);
    try {
      const res = await api<{ workspaceId: string; alreadyMember: boolean }>(`/invites/${encodeURIComponent(token)}/accept`, {
        method: "POST",
        workspaceId: null,
      });
      storeWorkspaceId(res.workspaceId);
      navigate("/app", { replace: true });
    } catch (err) {
      setAcceptError(errorMessage(err, "We couldn't accept this invitation."));
      setAccepting(false);
    }
  }

  async function signOut() {
    try {
      await authClient.signOut();
    } catch {
      // ignore
    }
    storeWorkspaceId(null);
    window.location.reload();
  }

  const loginHref = `/login?redirect=${encodeURIComponent(`/invite/${token}`)}`;
  const signupHref = `/signup?redirect=${encodeURIComponent(`/invite/${token}`)}`;

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-5 sm:px-8">
        <Link to="/" aria-label="Fastpace home">
          <Logo />
        </Link>
        {signedIn ? (
          <button
            type="button"
            onClick={() => void signOut()}
            className={buttonClasses({ variant: "ghost", size: "sm" })}
          >
            <LogOut className="size-3.5" /> Sign out
          </button>
        ) : (
          <Link to="/login" className={buttonClasses({ variant: "ghost", size: "sm" })}>
            Log in
          </Link>
        )}
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-20 pt-8 sm:items-center sm:pt-0">
        <div className="w-full max-w-[480px]">
          {checkingSession || loading ? (
            <Card>
              <LoadingBlock label="Checking your invitation…" />
            </Card>
          ) : !signedIn ? (
            <Card className="p-7 text-center sm:p-8">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <Mail className="size-6" />
              </div>
              <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand">Workspace invitation</p>
              <h1 className="mt-2 font-display text-[30px] font-semibold leading-[1.1] tracking-[-0.025em] text-ink">
                You’ve been invited to a team on Fastpace.
              </h1>
              <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">
                Log in or create an account with the email address the invitation was sent to, and you’ll be able to join the workspace
                right away.
              </p>
              <div className="mt-6 flex flex-col gap-2">
                <Link to={loginHref} className={buttonClasses({ variant: "primary", size: "lg", className: "w-full" })}>
                  Log in to accept <ArrowRight className="size-4" />
                </Link>
                <Link to={signupHref} className={buttonClasses({ variant: "secondary", size: "lg", className: "w-full" })}>
                  Create an account
                </Link>
              </div>
            </Card>
          ) : loadError || !details ? (
            <Card className="p-7 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
                <AlertCircle className="size-6" />
              </div>
              <h1 className="mt-4 font-display text-[26px] font-semibold tracking-[-0.02em] text-ink">Invitation not available</h1>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{loadError || "This invitation link is not valid."}</p>
              <Link to="/app" className={buttonClasses({ variant: "primary", className: "mt-5" })}>
                Go to your workspace
              </Link>
            </Card>
          ) : (
            <Card className="p-7 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                  <Mail className="size-6" />
                </div>
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand">Workspace invitation</p>
                  <p className="text-[13px] text-ink-mute">Sent to {details.invite.email}</p>
                </div>
              </div>

              <h1 className="mt-5 font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.025em] text-ink">
                Join {details.invite.workspaceName}
              </h1>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">
                <span className="font-semibold text-ink">{details.invite.inviterName}</span> invited you to join as{" "}
                <Badge tone="brand" className="align-middle">
                  {details.invite.role}
                </Badge>
                . You’ll be able to see the queue, schedule messages and work with the team.
              </p>

              <div className="mt-5 rounded-xl border border-line bg-paper/60 px-4 py-3 text-[13px] text-ink-soft">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-ink">Signed in as</span> {details.currentUser.email}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-mute">
                  <Clock3 className="size-3.5" /> Invitation expires {new Date(details.invite.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </div>
              </div>

              {acceptError ? (
                <Alert tone="danger" className="mt-4">
                  {acceptError}
                </Alert>
              ) : null}

              <div className="mt-6">
                {details.invite.accepted ? (
                  <Alert tone="warn" title="This invitation has already been used">
                    If it was used by you, open your workspace. Otherwise ask for a new invite.
                  </Alert>
                ) : details.invite.expired ? (
                  <Alert tone="warn" title="This invitation has expired">
                    Ask {details.invite.inviterName} to send you a fresh invitation.
                  </Alert>
                ) : !details.invite.emailMatches ? (
                  <Alert tone="warn" title="This invite is for a different email">
                    It was sent to <span className="font-semibold">{details.invite.email}</span>, but you’re signed in as{" "}
                    <span className="font-semibold">{details.currentUser.email}</span>. Sign out and log in with the invited address.
                  </Alert>
                ) : null}

                <div className="mt-5 flex flex-col gap-2">
                  {details.invite.emailMatches && !details.invite.expired && !details.invite.accepted ? (
                    <Button size="lg" className="w-full" onClick={() => void accept()} loading={accepting}>
                      {accepting ? "Joining…" : `Join ${details.invite.workspaceName}`} {!accepting ? <ArrowRight className="size-4" /> : null}
                    </Button>
                  ) : (
                    <>
                      {!details.invite.emailMatches ? (
                        <Button size="lg" className="w-full" onClick={() => void signOut()}>
                          <LogOut className="size-4" /> Sign out and switch account
                        </Button>
                      ) : (
                        <Link to="/app" className={buttonClasses({ variant: "primary", size: "lg", className: "w-full" })}>
                          <CheckCircle2 className="size-4" /> Open Fastpace
                        </Link>
                      )}
                    </>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}
