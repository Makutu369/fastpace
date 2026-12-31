import * as React from "react";
import { Link, useLoaderData, useNavigate, useParams, type LoaderFunctionArgs } from "react-router";
import { ArrowRight, AlertCircle, CheckCircle2, Clock3, LogOut, Mail } from "lucide-react";
import { Logo } from "~/components/Logo";
import { Alert, Badge, Button, Card, buttonClasses } from "~/components/ui";
import { api, errorMessage } from "~/lib/api";
import { authClient, storeWorkspaceId } from "~/lib/auth";
import { serverApi, serverLoadMe, ServerApiError } from "~/lib/server-api";
import type { InviteDetails } from "~/lib/types";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = params.token;
  if (!token) throw new Response("Invitation not found", { status: 404 });
  const me = await serverLoadMe(request);
  if (!me) {
    return { signedIn: false, details: null as InviteDetails | null, loadError: null as string | null };
  }
  try {
    const details = await serverApi<InviteDetails>(request, `/invites/${encodeURIComponent(token)}`, {
      workspaceId: null,
      redirectOnUnauthorized: false,
    });
    return { signedIn: true, details, loadError: null as string | null };
  } catch (err) {
    if (err instanceof ServerApiError) {
      return { signedIn: true, details: null as InviteDetails | null, loadError: err.message };
    }
    throw err;
  }
}

export function meta() {
  return [{ title: "Workspace invitation — PaceSend" }];
}

export default function InvitePage() {
  const initialData = useLoaderData<typeof loader>();
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const signedIn = initialData.signedIn;
  const details = initialData.details;
  const loadError = initialData.loadError;
  const [accepting, setAccepting] = React.useState(false);
  const [acceptError, setAcceptError] = React.useState<string | null>(null);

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
        <Link to="/" aria-label="PaceSend home">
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

      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center sm:px-5 sm:pb-20 sm:pt-0">
        <div className="w-full max-w-[480px]">
          {!signedIn ? (
            <Card className="p-5 text-center sm:p-8">
              <Mail className="mx-auto size-7 text-ink-mute" />
              <p className="mt-4 text-[14.5px] font-medium text-ink-mute">Workspace invitation</p>
              <h1 className="mt-2 font-display text-[27px] font-semibold leading-[1.12] tracking-[-0.025em] text-ink sm:text-[34px]">
                You’ve been invited to a team on PaceSend.
              </h1>
              <p className="mt-3 text-[16.5px] leading-relaxed text-ink-soft">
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
              <AlertCircle className="mx-auto size-7 text-danger" />
              <h1 className="mt-3 font-display text-[30px] font-semibold tracking-[-0.02em] text-ink">Invitation not available</h1>
              <p className="mt-2 text-[16px] leading-relaxed text-ink-soft">{loadError || "This invitation link is not valid."}</p>
              <Link to="/app" className={buttonClasses({ variant: "primary", className: "mt-5" })}>
                Go to your workspace
              </Link>
            </Card>
          ) : (
            <Card className="p-5 sm:p-8">
              <div className="flex items-center gap-3">
                <Mail className="size-6 shrink-0 text-ink-mute" />
                <div>
                  <p className="text-[14.5px] font-medium text-ink-soft">Workspace invitation</p>
                  <p className="text-[15px] text-ink-mute">Sent to {details.invite.email}</p>
                </div>
              </div>

              <h1 className="mt-5 font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-ink">
                Join {details.invite.workspaceName}
              </h1>
              <p className="mt-2 text-[16.5px] leading-relaxed text-ink-soft">
                <span className="font-semibold text-ink">{details.invite.inviterName}</span> invited you to join as{" "}
                <Badge tone="brand" className="align-middle">
                  {details.invite.role}
                </Badge>
                . You’ll be able to see your messages, schedule new ones and work with the team.
              </p>

              <div className="mt-5 rounded-xl border border-white/[0.05] bg-paper/60 px-4 py-3 text-[15px] text-ink-soft">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-ink">Signed in as</span> {details.currentUser.email}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[14px] text-ink-mute">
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
                          <CheckCircle2 className="size-4" /> Open PaceSend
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
