import * as React from "react";
import { Link, useLoaderData, useSearchParams, type LoaderFunctionArgs } from "react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock3,
  CreditCard,
  Info,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { api, errorMessage } from "~/lib/api";
import type { BillingResponse, PaymentRow, Plan } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import { formatDateShort, formatFullDateTime, money, planIntervalLabel } from "~/lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Status,
  buttonClasses,
} from "~/components/ui";
import { LoadError, UsageMeter } from "~/components/app-bits";
import { PlanCard } from "~/components/marketing";
import { useToast } from "~/components/Toast";
import { cn } from "~/lib/utils";

export function meta() {
  return [{ title: "Billing & plan — PaceSend" }];
}

interface VerifyBanner {
  tone: "success" | "danger" | "info";
  title: string;
  message: string;
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const billing = await serverApi<BillingResponse>(request, "/billing");
    return { billing, error: null as string | null };
  } catch (err) {
    if (err instanceof ServerApiError) return { billing: null, error: err.message };
    throw err;
  }
}

export function shouldRevalidate({
  currentUrl,
  nextUrl,
}: {
  currentUrl: URL;
  nextUrl: URL;
}) {
  // Billing data is not URL-driven. Clearing the Paystack reference after
  // verification should not re-run the loader.
  return currentUrl.pathname !== nextUrl.pathname;
}

export default function BillingPage() {
  const initialData = useLoaderData<typeof loader>();
  const { me, refresh } = useWorkspace();
  const toast = useToast();
  const tz = me.workspace.timezone || "UTC";
  const [searchParams, setSearchParams] = useSearchParams();
  const reference = searchParams.get("reference") || searchParams.get("trxref") || "";

  const [billing, setBilling] = React.useState<BillingResponse | null>(() => initialData.billing);
  const [error, setError] = React.useState<string | null>(() => initialData.error);
  const [refreshing, setRefreshing] = React.useState(false);
  const [verifyBanner, setVerifyBanner] = React.useState<VerifyBanner | null>(null);
  const [verifying, setVerifying] = React.useState(false);
  const [checkingOut, setCheckingOut] = React.useState<string | null>(null);
  const [downgradeTarget, setDowngradeTarget] = React.useState<Plan | null>(null);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [canceling, setCanceling] = React.useState(false);
  const verifiedRef = React.useRef<string | null>(null);

  const load = React.useCallback(async (mode: "retry" | "silent" | "manual") => {
    if (mode === "manual") setRefreshing(true);
    try {
      const res = await api<BillingResponse>("/billing");
      setBilling(res);
      setError(null);
    } catch (err) {
      if (mode !== "silent") setError(errorMessage(err, "Couldn't load your billing details."));
    } finally {
      if (mode === "manual") setRefreshing(false);
    }
  }, []);

  // Verify a Paystack payment when Paystack redirects back here.
  React.useEffect(() => {
    if (!reference) return;
    if (verifiedRef.current === reference) return;
    verifiedRef.current = reference;
    let cancelled = false;
    setVerifying(true);
    setVerifyBanner(null);
    (async () => {
      try {
        const res = await api<{ status: string; activated: boolean; billing: BillingResponse }>("/billing/verify", {
          method: "POST",
          body: { reference },
        });
        if (cancelled) return;
        setBilling(res.billing);
        setError(null);
        if (res.status === "success") {
          const planName = res.billing.plan.name;
          const until = res.billing.subscription?.currentPeriodEnd
            ? ` Your plan is active until ${formatDateShort(res.billing.subscription.currentPeriodEnd)}.`
            : "";
          setVerifyBanner({
            tone: "success",
            title: res.activated ? `Payment confirmed — you're on ${planName}` : "Payment already confirmed",
            message: res.activated ? `Thanks! ${planName} is active now.${until}` : `${planName} is active on this workspace.`,
          });
          toast.success(res.activated ? `Welcome to ${planName}!` : "Payment already confirmed.");
          void refresh();
        } else if (["failed", "reversed", "abandoned"].includes(res.status)) {
          setVerifyBanner({
            tone: "danger",
            title: "That payment didn't go through",
            message: `Paystack reported the payment as “${res.status}”. You haven't been moved to a new plan — you can try again whenever you're ready.`,
          });
        } else {
          setVerifyBanner({
            tone: "info",
            title: "Payment is still pending",
            message: `Paystack hasn't confirmed this payment yet (status: ${res.status}). Refresh this page in a moment, or check your Paystack email.`,
          });
        }
      } catch (err) {
        if (cancelled) return;
        setVerifyBanner({
          tone: "danger",
          title: "We couldn't verify that payment",
          message: `${errorMessage(err, "Something went wrong while confirming your payment.")} If you were charged, contact support with reference ${reference}.`,
        });
      } finally {
        if (!cancelled) {
          setVerifying(false);
          const next = new URLSearchParams();
          setSearchParams(next, { replace: true });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reference, refresh, setSearchParams]);

  async function startCheckout(plan: Plan) {
    if (plan.priceMinor === 0) {
      setDowngradeTarget(plan);
      return;
    }
    setCheckingOut(plan.code);
    try {
      const res = await api<{ authorizationUrl?: string; reference?: string; free?: boolean; planCode?: string }>("/billing/checkout", {
        method: "POST",
        body: { planCode: plan.code },
      });
      if (res.free) {
        toast.success("You're on the Free plan now.");
        await load("silent");
        void refresh();
        return;
      }
      if (res.authorizationUrl) {
        window.location.assign(res.authorizationUrl);
        return;
      }
      toast.error("Paystack didn't return a checkout link. Please try again.");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't start checkout. Please try again."));
    } finally {
      setCheckingOut(null);
    }
  }

  async function confirmDowngrade() {
    if (!downgradeTarget) return;
    setCheckingOut(downgradeTarget.code);
    try {
      await api<{ free: boolean; planCode: string }>("/billing/checkout", {
        method: "POST",
        body: { planCode: downgradeTarget.code },
      });
      toast.success("You're on the Free plan now.");
      setDowngradeTarget(null);
      await load("silent");
      void refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't switch to the Free plan."));
    } finally {
      setCheckingOut(null);
    }
  }

  async function cancelRenewal() {
    setCanceling(true);
    try {
      await api<{ subscription: { cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null } }>("/billing/cancel", { method: "POST" });
      setCancelOpen(false);
      toast.success("Renewal canceled. You keep your plan until the end of the period.");
      await load("silent");
      void refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't cancel the renewal. Please try again."));
    } finally {
      setCanceling(false);
    }
  }

  if (error && !billing) {
    return <LoadError message={error} onRetry={() => void load("retry")} />;
  }
  if (!billing) return null;

  const plan = billing.plan;
  const sub = billing.subscription;
  const isFree = plan.priceMinor === 0 || plan.code === "free";
  const currentPlanRow = billing.plans.find((p) => p.code === plan.code);
  const planNames = new Map(billing.plans.map((p) => [p.code, p.name]));
  const periodEnd = sub?.currentPeriodEnd ?? null;
  const sortedPlans = [...billing.plans].sort((a, b) => a.priceMinor - b.priceMinor);
  const hasPaidPlans = sortedPlans.some((p) => p.priceMinor > 0);

  return (
    <div className="space-y-7">
      <PageHeader
        title="Your plan and billing"
        description="See what you're on, how much you've used this month, and switch plans whenever you need. Prices are shown in your workspace currency."
        actions={
          <Button variant="secondary" onClick={() => void load("manual")} loading={refreshing}>
            {!refreshing ? <RefreshCw className="size-4" /> : null}
            Refresh
          </Button>
        }
      />

      {verifying ? (
        <Alert tone="info" title="Confirming your payment with Paystack…">
          Hold on a moment — we&apos;re verifying reference <span className="font-mono text-[14px]">{reference}</span> and activating your plan.
        </Alert>
      ) : null}

      {verifyBanner ? (
        <Alert
          tone={verifyBanner.tone}
          title={verifyBanner.title}
          action={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setVerifyBanner(null)}
              className="h-8 rounded-full bg-white/[0.08] px-3.5 text-[13.5px] font-semibold text-white hover:bg-white/[0.15]"
            >
              Dismiss
            </Button>
          }
        >
          {verifyBanner.message}
        </Alert>
      ) : null}

      {!billing.paystackConfigured && hasPaidPlans ? (
        <Alert tone="warn" title="Payments aren't switched on for this deployment yet" action={null}>
          Card, mobile money and bank transfer checkout needs <span className="font-mono text-[14px]">PAYSTACK_SECRET_KEY</span> on the API worker. You can still use the
          Free plan and upgrade as soon as payments are enabled.
        </Alert>
      ) : null}

      {/* Current plan */}
      <Card className="overflow-hidden">
        <div className="relative flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <CreditCard className="mt-1 size-5 shrink-0 text-ink-mute" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="font-display text-[29px] font-semibold leading-none tracking-[-0.02em] text-ink">{plan.name}</h2>
                <Badge tone="brand">Current plan</Badge>
                {plan.code !== "free" && sub && !sub.cancelAtPeriodEnd ? (
                  <Status tone="green" icon={CircleCheck}>
                    {sub.recurring ? "Auto-renews" : "Active"}
                  </Status>
                ) : null}
                {sub?.cancelAtPeriodEnd ? (
                  <Status tone="amber" icon={Clock3}>
                    Cancels at period end
                  </Status>
                ) : null}
              </div>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
                {currentPlanRow?.description || "Your current PaceSend plan."}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14.5px] text-ink-mute">
                <span className="font-semibold text-ink">
                  {money(plan.priceMinor, plan.currency)}
                  <span className="font-normal text-ink-mute">{isFree ? " forever" : planIntervalLabel(plan.interval)}</span>
                </span>
                {!isFree && periodEnd ? (
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="size-3.5" />
                    {sub?.cancelAtPeriodEnd
                      ? `Ends ${formatDateShort(periodEnd)}`
                      : sub?.recurring
                        ? `Renews ${formatDateShort(periodEnd)}`
                        : `Active until ${formatDateShort(periodEnd)}`}
                  </span>
                ) : isFree ? (
                  <span>No card required — 50 messages every month, on us.</span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {!isFree && sub && !sub.cancelAtPeriodEnd ? (
              <Button variant="secondary" onClick={() => setCancelOpen(true)} disabled={canceling || checkingOut !== null}>
                Cancel renewal
              </Button>
            ) : null}
            {isFree ? (
              <Link to="/pricing" className={buttonClasses({ variant: "primary", size: "md" })}>
                <Sparkles className="size-4" /> Compare plans
              </Link>
            ) : null}
            <Link to="/app/schedule" className={buttonClasses({ variant: isFree ? "secondary" : "primary", size: "md" })}>
              New post <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>

        {sub?.cancelAtPeriodEnd && periodEnd && !isFree ? (
          <div className="flex items-start gap-2.5 border-t border-warn/30 bg-warn-soft px-5 py-3 text-[14.5px] leading-relaxed text-[#fde68a] sm:px-6">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              Renewal is canceled. You keep {plan.name} features until <span className="font-semibold">{formatDateShort(periodEnd)}</span>, then the workspace
              moves to the Free plan. Your scheduled messages and history are kept.
            </span>
          </div>
        ) : null}
        {!isFree && sub && !sub.recurring && !sub.cancelAtPeriodEnd && periodEnd ? (
          <div className="flex items-start gap-2.5 border-t border-line-soft bg-paper/60 px-5 py-3 text-[14.5px] leading-relaxed text-ink-soft sm:px-6">
            <Info className="mt-0.5 size-4 shrink-0 text-ink-mute" />
            <span>
              This plan was paid as a one-time period and doesn&apos;t renew automatically. It stays active until{" "}
              <span className="font-semibold text-ink">{formatDateShort(periodEnd)}</span>; after that the workspace moves to the Free plan unless you
              upgrade again.
            </span>
          </div>
        ) : null}
      </Card>

      {/* Usage */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <UsageCard
          title="Messages this month"
          used={billing.quota.messages.used}
          limit={billing.quota.messages.limit}
          note={`Direct messages · resets ${formatDateShort(me.usage.periodEnd)}`}
        />
        <UsageCard
          title="Status posts this month"
          used={billing.quota.statusPosts.used}
          limit={billing.quota.statusPosts.limit}
          note={`Resets ${formatDateShort(me.usage.periodEnd)}`}
        />
        <UsageCard
          title="Group posts this month"
          used={billing.quota.groupPosts.used}
          limit={billing.quota.groupPosts.limit}
          note={`Resets ${formatDateShort(me.usage.periodEnd)}`}
        />
        <UsageCard
          title="Scheduled right now"
          used={billing.quota.queued.used}
          limit={billing.quota.queued.limit}
          note="Direct messages waiting to send"
        />
        <UsageCard
          title="WhatsApp numbers"
          used={billing.quota.accounts.used}
          limit={billing.quota.accounts.limit}
          note="Connected or ready to link"
        />
        <UsageCard
          title="Saved contacts"
          used={billing.quota.contacts.used}
          limit={billing.quota.contacts.limit}
          note="People you message"
        />
      </div>

      {/* Plans */}
      {sortedPlans.length > 0 ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink">Choose the right plan</h2>
              <p className="mt-1 text-[15.5px] text-ink-soft">
                Switch anytime. When you move to a bigger plan, you get the higher limits right away and the new period starts today.
              </p>
            </div>
            {!billing.paystackConfigured && hasPaidPlans ? (
              <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-warn">
                <AlertTriangle className="size-3.5" /> Paid checkout needs Paystack keys
              </span>
            ) : null}
          </div>
          <div className="grid gap-5 pt-3 md:grid-cols-2 xl:grid-cols-4">
            {sortedPlans.map((p) => {
              const current = p.code === plan.code;
              const isPlanFree = p.priceMinor === 0;
              const disabledPaid = !isPlanFree && !billing.paystackConfigured;
              const loadingThis = checkingOut === p.code;
              let action: React.ReactNode;
              if (current) {
                action = (
                  <div className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-line bg-paper/60 text-[15px] font-semibold text-ink-soft">
                    <Check className="size-4" /> Current plan
                  </div>
                );
              } else if (isPlanFree) {
                action = (
                  <Button
                    variant="secondary"
                    className="w-full"
                    loading={loadingThis}
                    disabled={checkingOut !== null || canceling}
                    onClick={() => void startCheckout(p)}
                  >
                    Switch to {p.name}
                  </Button>
                );
              } else if (disabledPaid) {
                action = (
                  <Button variant="secondary" className="w-full" disabled title="Payments aren't configured on this deployment yet">
                    Unavailable — payments not configured
                  </Button>
                );
              } else {
                const upgrading = p.priceMinor > plan.priceMinor || isFree;
                action = (
                  <Button
                    variant={p.code === "starter" ? "primary" : "secondary"}
                    className={cn("w-full", p.code === "starter" && "bg-white text-[#0e0e0e] hover:bg-pink hover:text-white")}
                    loading={loadingThis}
                    disabled={checkingOut !== null || canceling}
                    onClick={() => void startCheckout(p)}
                  >
                    {upgrading ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                    {!loadingThis ? <ArrowUpRight className="size-4" /> : null}
                  </Button>
                );
              }
              return (
                <PlanCard
                  key={p.code}
                  plan={p}
                  highlight={p.code === "starter"}
                  current={current}
                  action={action}
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-white/[0.05] bg-surface/70 px-4 py-3 text-[14px] text-ink-mute">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-brand-bright" /> Payments handled securely by Paystack
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CreditCard className="size-3.5" /> Mobile money, card and bank transfer
            </span>
            <span className="inline-flex items-center gap-1.5">
              <RefreshCw className="size-3.5" /> Switch or cancel anytime
            </span>
          </div>
        </section>
      ) : null}

      {/* Payments */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Payment history"
          description="Every checkout on this workspace, newest first."
          action={<Badge tone="slate">{billing.payments.length} total</Badge>}
        />
        {billing.payments.length === 0 ? (
          <div className="border-t border-line-soft">
            <EmptyState
              icon={<ReceiptText className="size-5" />}
              title="No payments yet"
              description="When you upgrade to a paid plan, receipts and references appear here."
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-line-soft border-t border-line-soft md:hidden">
              {billing.payments.map((p) => (
                <PaymentCard key={p.id} payment={p} planName={planNames.get(p.planCode) || p.planCode} tz={tz} />
              ))}
            </ul>
            <div className="hidden overflow-x-auto border-t border-line-soft md:block">
              <table className="w-full min-w-[620px] text-left text-[15px]">
                <thead>
                  <tr className="border-b border-line-soft bg-paper/60 text-[14px] font-medium text-ink-mute">
                    <th className="px-5 py-2.5 font-semibold">Date</th>
                    <th className="px-5 py-2.5 font-semibold">Plan</th>
                    <th className="px-5 py-2.5 font-semibold">Reference</th>
                    <th className="px-5 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {billing.payments.map((p) => (
                    <PaymentTableRow key={p.id} payment={p} planName={planNames.get(p.planCode) || p.planCode} tz={tz} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <ConfirmDialog
        open={!!downgradeTarget}
        onClose={() => (checkingOut ? undefined : setDowngradeTarget(null))}
        onConfirm={() => void confirmDowngrade()}
        title={`Switch to ${downgradeTarget?.name ?? "Starter"}?`}
        description={
          <>
            You&apos;ll move to the free plan right away. Your limits drop to 1 WhatsApp number, 10 scheduled messages a month, 100 contacts and 10 scheduled messages, and any
            automatic renewal is canceled. Extra numbers or contacts aren&apos;t deleted — they&apos;re just over the limit until you upgrade again.
          </>
        }
        confirmLabel="Switch to free plan"
        tone="danger"
        loading={checkingOut === downgradeTarget?.code}
      />

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => (canceling ? undefined : setCancelOpen(false))}
        onConfirm={() => void cancelRenewal()}
        title="Cancel your renewal?"
        description={
          <>
            Your {plan.name} plan stays active until{" "}
            <span className="font-semibold text-ink">{periodEnd ? formatDateShort(periodEnd) : "the end of the current period"}</span>. After that the workspace
            moves to the Free plan. You can upgrade again anytime.
          </>
        }
        confirmLabel="Cancel renewal"
        cancelLabel="Keep my plan"
        tone="danger"
        loading={canceling}
      />
    </div>
  );
}

function UsageCard({
  title,
  used,
  limit,
  note,
}: {
  title: string;
  used: number;
  limit: number | null;
  note: string;
}) {
  return (
    <Card className="p-5">
      <div className="text-[14.5px] font-medium text-ink-soft">{title}</div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-display text-[34px] font-semibold leading-none tracking-[-0.03em] text-ink tabular">{used.toLocaleString()}</span>
        <span className="text-[15px] font-medium text-ink-mute tabular">
          {limit == null ? "Unlimited" : `/ ${limit.toLocaleString()}`}
        </span>
      </div>
      <UsageMeter used={used} limit={limit} className="mt-3" showLabel={false} />
      <div className="mt-2 text-[13.5px] text-ink-mute">{note}</div>
    </Card>
  );
}

const paymentStatus: Record<string, { tone: "green" | "amber" | "red" | "slate"; icon: LucideIcon; label: string }> = {
  success: { tone: "green", icon: CircleCheck, label: "Paid" },
  pending: { tone: "amber", icon: Clock3, label: "Pending" },
  failed: { tone: "red", icon: CircleX, label: "Failed" },
  abandoned: { tone: "slate", icon: CircleDashed, label: "Abandoned" },
  reversed: { tone: "red", icon: RotateCcw, label: "Reversed" },
};

function PaymentTableRow({ payment, planName, tz }: { payment: PaymentRow; planName: string; tz: string }) {
  const status = paymentStatus[payment.status] ?? { tone: "slate" as const, icon: CircleDashed, label: payment.status };
  return (
    <tr className="transition hover:bg-paper/40">
      <td className="whitespace-nowrap px-5 py-3 text-ink-soft tabular">
        {formatFullDateTime(payment.paidAt || payment.createdAt, tz)}
      </td>
      <td className="whitespace-nowrap px-5 py-3 font-semibold text-ink">{planName}</td>
      <td className="whitespace-nowrap px-5 py-3 font-mono text-[13.5px] text-ink-mute">{payment.reference}</td>
      <td className="whitespace-nowrap px-5 py-3">
        <Status tone={status.tone} icon={status.icon}>
          {status.label}
        </Status>
      </td>
      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold text-ink tabular">
        {money(payment.amountMinor, payment.currency)}
      </td>
    </tr>
  );
}


function PaymentCard({ payment, planName, tz }: { payment: PaymentRow; planName: string; tz: string }) {
  const status = paymentStatus[payment.status] ?? { tone: "slate" as const, icon: CircleDashed, label: payment.status };
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[16px] font-semibold text-ink">{planName}</div>
          <div className="mt-0.5 text-[14px] text-ink-mute tabular">{formatFullDateTime(payment.paidAt || payment.createdAt, tz)}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[16px] font-semibold text-ink tabular">{money(payment.amountMinor, payment.currency)}</div>
          <div className="mt-1 flex justify-end">
            <Status tone={status.tone} icon={status.icon}>
              {status.label}
            </Status>
          </div>
        </div>
      </div>
      <div className="mt-2 flex min-w-0 items-center gap-1.5 text-[13px] text-ink-mute">
        <span className="shrink-0">Ref</span>
        <span className="min-w-0 break-all font-mono text-[12.5px]">{payment.reference}</span>
      </div>
    </li>
  );
}
