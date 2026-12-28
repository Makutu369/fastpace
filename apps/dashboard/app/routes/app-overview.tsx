import * as React from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCheck,
  Clock3,
  Inbox,
  Plus,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import { api, errorMessage, isAbort } from "~/lib/api";
import { useInterval } from "~/lib/hooks";
import type { OverviewResponse, ScheduledItem } from "~/lib/types";
import { useWorkspace } from "~/lib/workspace";
import {
  displayPhone,
  formatTimeAgo,
  greetingForNow,
  scheduleClock,
  scheduleDayLabel,
} from "~/lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Skeleton,
  StatusBadge,
  buttonClasses,
} from "~/components/ui";
import { LoadError, MediaChip, UsageMeter } from "~/components/app-bits";

export function meta() {
  return [{ title: "Overview — Fastpace" }];
}

export default function OverviewPage() {
  const { me, refresh } = useWorkspace();
  const [data, setData] = React.useState<OverviewResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const tz = data?.workspace.timezone || me.workspace.timezone;

  const load = React.useCallback(
    async (mode: "initial" | "silent" | "manual", signal?: AbortSignal) => {
      if (mode === "initial") setError(null);
      if (mode === "manual") setRefreshing(true);
      try {
        const res = await api<OverviewResponse>("/overview", { signal });
        setData(res);
        setError(null);
      } catch (err) {
        if (isAbort(err)) return;
        if (mode !== "silent") setError(errorMessage(err, "Couldn't load your overview."));
      } finally {
        if (mode === "manual") setRefreshing(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    void load("initial", controller.signal);
    return () => controller.abort();
  }, [load]);

  useInterval(() => {
    void load("silent");
  }, 15000);

  async function manualRefresh() {
    await Promise.all([load("manual"), refresh()]);
  }

  if (!data && !error) {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[128px]" />
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
          <Skeleton className="h-[380px]" />
          <Skeleton className="h-[380px]" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return <LoadError message={error} onRetry={() => void load("initial")} />;
  }
  if (!data) return null;

  const { counts, quota, plan } = data;
  const firstName = (me.user.name || "").trim().split(/\s+/)[0] || "there";
  const greeting = greetingForNow(tz);
  const noAccounts = counts.accounts === 0;
  const allDisconnected = !noAccounts && counts.connectedAccounts === 0;

  return (
    <div className="space-y-7">
      <PageHeader
        title={`${greeting}, ${firstName}.`}
        description="Here's what's happening with your WhatsApp queue today."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => void manualRefresh()} loading={refreshing} aria-label="Refresh overview">
              {!refreshing ? <RefreshCw className="size-3.5" /> : null}
              Refresh
            </Button>
            <Link to="/app/schedule" className={buttonClasses({ variant: "primary" })}>
              <Plus className="size-4" strokeWidth={2.2} /> New message
            </Link>
          </>
        }
      />

      {noAccounts ? (
        <OnboardingCard />
      ) : allDisconnected ? (
        <Alert
          tone="warn"
          title="No WhatsApp number is connected"
          action={
            <Link to="/app/accounts" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              Connect a number <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          Scheduled messages wait safely in the queue and pause until you reconnect your phone.
        </Alert>
      ) : null}

      {counts.failed + counts.unknown > 0 ? (
        <Alert
          tone="danger"
          title={`${counts.failed + counts.unknown} message${counts.failed + counts.unknown === 1 ? "" : "s"} need${counts.failed + counts.unknown === 1 ? "s" : ""} your attention`}
          action={
            <Link to="/app/queue?tab=attention" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              Review messages <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          Some messages failed or had an unclear outcome. Review them before rescheduling.
        </Alert>
      ) : null}

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[14.5px] font-medium text-ink-soft">Messages this month</div>
            <Inbox className="size-4 text-ink-mute/70" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[36px] font-semibold leading-none tracking-[-0.04em] text-ink tabular">
              {quota.monthly.used.toLocaleString()}
            </span>
            <span className="text-[15px] font-medium text-ink-mute tabular">/ {quota.monthly.limit.toLocaleString()}</span>
          </div>
          <UsageMeter used={quota.monthly.used} limit={quota.monthly.limit} className="mt-4" showLabel={false} />
          <div className="mt-2.5 flex items-center justify-between text-[14px] text-ink-mute">
            <span>{quota.monthly.remaining.toLocaleString()} left on {plan.name}</span>
            {plan.code === "free" ? (
              <Link to="/app/billing" className="font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright">
                Upgrade
              </Link>
            ) : null}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[14.5px] font-medium text-ink-soft">In the queue</div>
            <CalendarClock className="size-4 text-ink-mute/70" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[36px] font-semibold leading-none tracking-[-0.04em] text-ink tabular">
              {counts.upcoming.toLocaleString()}
            </span>
            <span className="text-[15px] font-medium text-ink-mute">waiting</span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-mute">
            <span>{counts.scheduled} scheduled</span>
            {counts.processing > 0 ? <span className="text-warn">{counts.processing} sending</span> : null}
            {counts.paused > 0 ? <span className="text-warn">{counts.paused} paused</span> : null}
          </div>
          <Link
            to="/app/queue"
            className="mt-2.5 inline-flex items-center gap-1 text-[14px] font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright"
          >
            Open queue <ArrowRight className="size-3" />
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[14.5px] font-medium text-ink-soft">Delivered</div>
            <CheckCheck className="size-4 text-ink-mute/70" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[36px] font-semibold leading-none tracking-[-0.04em] text-ink tabular">
              {counts.delivered.toLocaleString()}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-mute">
            <span>{counts.sentThisMonth} sent this month</span>
            <span>{counts.read} read</span>
          </div>
          <Link
            to="/app/history"
            className="mt-2.5 inline-flex items-center gap-1 text-[14px] font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright"
          >
            View history <ArrowRight className="size-3" />
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[14.5px] font-medium text-ink-soft">WhatsApp numbers</div>
            <Smartphone className="size-4 text-ink-mute/70" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[36px] font-semibold leading-none tracking-[-0.04em] text-ink tabular">
              {counts.connectedAccounts}
            </span>
            <span className="text-[15px] font-medium text-ink-mute tabular">/ {quota.accounts.limit} connected</span>
          </div>
          <div className="mt-4 text-[14px] text-ink-mute">
            {counts.inboundThisMonth} repl{counts.inboundThisMonth === 1 ? "y" : "ies"} received this month
          </div>
          <Link
            to="/app/accounts"
            className="mt-2.5 inline-flex items-center gap-1 text-[14px] font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright"
          >
            Manage numbers <ArrowRight className="size-3" />
          </Link>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        {/* Upcoming */}
        <Card className="overflow-hidden">
          <CardHeader
            title="Up next"
            description="Your next scheduled messages, in the order they'll go out."
            action={
              <Link
                to="/app/queue"
                className="inline-flex items-center gap-1 text-[14.5px] font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright"
              >
                View queue <ArrowRight className="size-3" />
              </Link>
            }
          />
          {data.upcoming.items.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="size-4.5" />}
              title="Nothing scheduled yet"
              description="Write a reminder, receipt or follow-up now and Fastpace will send it at the right moment."
              action={
                <Link to="/app/schedule" className={buttonClasses({ variant: "primary", size: "sm" })}>
                  <Plus className="size-3.5" /> New message
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-line-soft border-t border-line-soft">
              {data.upcoming.items.map((item) => (
                <UpcomingRow key={item.id} item={item} tz={tz} />
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          {/* Numbers */}
          <Card className="overflow-hidden">
            <CardHeader
              title="Your numbers"
              action={
                <Link
                  to="/app/accounts"
                  className="text-[14.5px] font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright"
                >
                  Manage
                </Link>
              }
            />
            {data.accounts.length === 0 ? (
              <div className="border-t border-line-soft px-5 py-5 text-[15px] text-ink-mute">No WhatsApp numbers yet.</div>
            ) : (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.accounts.map((a) => (
                  <li key={a.id}>
                    <Link to={`/app/accounts/${a.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-paper">
                      <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft">
                        <Smartphone className="size-3.5" />
                        {a.status === "connected" ? (
                          <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-lime" aria-hidden />
                        ) : null}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-medium text-ink">{a.label}</div>
                        <div className="truncate text-[13.5px] text-ink-mute">
                          {a.phone ? displayPhone(a.phone) : "Phone not set"} · {a.pacingSeconds}s pacing
                        </div>
                      </div>
                      <StatusBadge status={a.status} kind="account" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Recent activity */}
          <Card className="overflow-hidden">
            <CardHeader
              title="Recent activity"
              action={
                <Link
                  to="/app/history"
                  className="text-[14.5px] font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright"
                >
                  All history
                </Link>
              }
            />
            {data.recentMessages.length === 0 ? (
              <div className="border-t border-line-soft px-5 py-6 text-center text-[15px] text-ink-mute">
                Messages you send and replies you receive will show up here.
              </div>
            ) : (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.recentMessages.slice(0, 6).map((m) => {
                  const inbound = m.direction === "inbound";
                  return (
                    <li key={m.id} className="flex items-start gap-3 px-5 py-3">
                      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-paper text-ink-mute">
                        {inbound ? <Inbox className="size-3" /> : <ArrowUpRight className="size-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[14.5px] font-medium text-ink">
                            {inbound ? displayPhone(m.fromPhone || m.toPhone) : displayPhone(m.toPhone)}
                          </span>
                          <span className="shrink-0 font-mono text-[12px] text-ink-mute">{formatTimeAgo(m.createdAt)}</span>
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-ink-soft">
                          {m.body || (m.kind && m.kind !== "text" ? `[${m.kind}]` : "—")}
                        </div>
                      </div>
                      <StatusBadge status={m.status} kind="message" className="mt-0.5 shrink-0 px-1.5 py-0 text-[12px]" />
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function UpcomingRow({ item, tz }: { item: ScheduledItem; tz: string }) {
  const recipient = item.contactName || displayPhone(item.toPhone);
  return (
    <li>
      <Link
        to={`/app/queue?tab=all&highlight=${item.id}`}
        className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-paper"
      >
        <div className="w-[82px] shrink-0">
          <div className="text-[13px] font-medium text-ink-mute">
            {scheduleDayLabel(item.scheduledFor, tz)}
          </div>
          <div className="mt-1 flex items-center gap-1 font-mono text-[13.5px] font-medium text-ink tabular">
            <Clock3 className="size-3 text-ink-mute" />
            {scheduleClock(item.scheduledFor, tz)}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-[15px] font-medium text-ink">{recipient}</span>
            {item.contactName ? <span className="text-[14px] text-ink-mute">{displayPhone(item.toPhone)}</span> : null}
          </div>
          <div className="mt-0.5 line-clamp-1 text-[14.5px] text-ink-soft">
            {item.body || (item.mediaKind ? `[${item.mediaKind} attachment]` : "—")}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {item.mediaFilename ? (
              <MediaChip filename={item.mediaFilename} kind={item.mediaKind} size={item.mediaSize} className="py-0.5 text-[12.5px]" />
            ) : null}
            <span className="text-[13px] text-ink-mute">{item.accountLabel || "WhatsApp"}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StatusBadge status={item.status} kind="scheduled" />
          {item.status === "paused" && item.accountStatus !== "connected" ? (
            <Badge tone="amber" className="px-1.5 py-0 text-[12px]">
              Number offline
            </Badge>
          ) : null}
        </div>
      </Link>
    </li>
  );
}

const ONBOARDING_STEPS = [
  {
    n: "01",
    title: "Connect your WhatsApp number",
    body: "Add your business number and scan the QR code with WhatsApp on your phone. It links just like WhatsApp Web.",
  },
  {
    n: "02",
    title: "Write a message",
    body: "Pick a contact or type a number, write your message, and attach a photo or PDF if you need to.",
  },
  {
    n: "03",
    title: "Choose when it sends",
    body: "Send right away or schedule it for later. Fastpace paces the queue and tracks delivery for you.",
  },
];

function OnboardingCard() {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-5 px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div>
          <div className="text-[14.5px] font-medium text-ink-soft">Getting started</div>
          <h2 className="mt-2 max-w-xl text-[26px] font-semibold leading-[1.15] tracking-[-0.03em] text-ink">
            Get your first message scheduled in about five minutes.
          </h2>
          <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-ink-soft">
            Three quick steps and you&apos;re set. The Starter plan is free and includes 50 messages every month.
          </p>
        </div>
        <Link to="/app/accounts" className={buttonClasses({ variant: "primary", className: "shrink-0" })}>
          Connect a number <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <ol className="grid divide-y divide-line-soft border-t border-line-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {ONBOARDING_STEPS.map((step) => (
          <li key={step.n} className="p-6">
            <span className="font-mono text-[13px] text-ink-mute">{step.n}</span>
            <h3 className="mt-2.5 text-[15.5px] font-semibold text-ink">{step.title}</h3>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-soft">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-paper px-6 py-3 text-[14px] text-ink-mute">
        <span>Your first 50 messages every month are on us — no card needed.</span>
        <Link to="/app/contacts" className="font-medium text-ink underline decoration-brand-bright/40 underline-offset-4 hover:text-brand-bright hover:decoration-brand-bright">
          Or add a contact first →
        </Link>
      </div>
    </Card>
  );
}
