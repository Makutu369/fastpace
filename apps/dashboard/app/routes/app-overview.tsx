import * as React from "react";
import { Link, useOutletContext, useLoaderData, type LoaderFunctionArgs } from "react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Clock3,
  Inbox,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  WifiOff,
} from "lucide-react";
import { api, errorMessage, isAbort } from "~/lib/api";
import { useInterval } from "~/lib/hooks";
import { cn, formatNumber } from "~/lib/utils";
import type { OverviewResponse, ScheduledItem } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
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
  Avatar,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Status,
  StatusBadge,
  buttonClasses,
} from "~/components/ui";
import { LoadError, MediaChip } from "~/components/app-bits";

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const overview = await serverApi<OverviewResponse>(request, "/overview");
    return { overview, error: null as string | null };
  } catch (err) {
    if (err instanceof ServerApiError) return { overview: null, error: err.message };
    throw err;
  }
}

export function meta() {
  return [{ title: "Overview — Fastpace" }];
}

export default function OverviewPage() {
  const initialData = useLoaderData<typeof loader>();
  const { me, refresh } = useWorkspace();
  const [data, setData] = React.useState<OverviewResponse | null>(() => initialData.overview);
  const updateOverview = useOutletContext<(value: OverviewResponse) => void>();
  React.useEffect(() => { if (data) updateOverview(data); }, [data, updateOverview]);
  const [error, setError] = React.useState<string | null>(() => initialData.error);
  const [refreshing, setRefreshing] = React.useState(false);
  const tz = data?.workspace.timezone || me.workspace.timezone;

  const load = React.useCallback(
    async (mode: "retry" | "silent" | "manual", signal?: AbortSignal) => {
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

  useInterval(() => {
    if (document.visibilityState === "visible") {
      void load("silent");
    }
  }, 15000);

  async function manualRefresh() {
    await Promise.all([load("manual"), refresh()]);
  }

  if (!data) {
    return error ? <LoadError message={error} onRetry={() => void load("retry")} /> : null;
  }

  const { counts, quota } = data;
  const firstName = (me.user.name || "").trim().split(/\s+/)[0] || "there";
  const greeting = greetingForNow(tz);
  const noAccounts = counts.accounts === 0;
  const allDisconnected = !noAccounts && counts.connectedAccounts === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>Your WhatsApp activity at a glance.</span>
            <Link
              to="/app/accounts"
              className="inline-flex items-center gap-1.5 rounded-full border border-line-soft bg-surface px-2.5 py-0.5 text-[12.5px] font-medium text-ink-soft transition hover:border-line hover:text-ink"
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  counts.connectedAccounts > 0
                    ? "bg-lime"
                    : allDisconnected
                      ? "bg-warn"
                      : "bg-ink-mute",
                )}
                aria-hidden="true"
              />
              {counts.connectedAccounts > 0
                ? `${counts.connectedAccounts} of ${counts.accounts} number${counts.accounts === 1 ? "" : "s"} live`
                : allDisconnected
                  ? "Numbers offline"
                  : "No numbers connected"}
            </Link>
          </span>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              onClick={() => void manualRefresh()}
              loading={refreshing}
              aria-label="Refresh overview"
            >
              {!refreshing ? <RefreshCw className="size-3.5" /> : null}
              Refresh
            </Button>
            <Link to="/app/schedule" className={buttonClasses({ variant: "primary" })}>
              <Plus className="size-4" strokeWidth={2.2} /> New message
            </Link>
          </>
        }
      />

      {error ? (
        <Alert
          tone="danger"
          title="Couldn't refresh overview"
          action={
            <Button variant="secondary" size="sm" onClick={() => void manualRefresh()}>
              Try again
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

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

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { title: "Upcoming", value: counts.upcoming, icon: CalendarClock, tone: "bg-warn-soft text-warn", to: "/app/queue", detail: "In the queue" },
          { title: "Sent", value: counts.sentThisMonth, icon: Send, tone: "bg-brand-soft text-brand-bright", to: "/app/history", detail: "This month" },
          { title: "Delivered", value: counts.delivered, icon: Smartphone, tone: "bg-info-soft text-info", to: "/app/history", detail: "This month" },
          { title: "Received", value: counts.inboundThisMonth, icon: Inbox, tone: "bg-pink-soft text-pink", to: "/app/history", detail: "This month" },
        ].map(({ title, value, tone, icon: Icon, to, detail }) => (
          <Link key={title} to={to} className="rounded-2xl border border-line-soft bg-surface p-4 shadow-card transition hover:border-brand-bright/40 sm:p-5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-ink-soft sm:text-sm">
              <span className={cn("grid size-8 place-items-center rounded-lg", tone)}><Icon className="size-4" /></span>
              {title}
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
              <strong className="text-2xl font-semibold tracking-tight tabular sm:text-3xl">{formatNumber(value)}</strong>
              <span className="text-xs text-ink-mute">{detail}</span>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        {/* Primary left column: Activity + Up next */}
        <div className="min-w-0 space-y-5">
          <OverviewActivityCard data={data} />

          {/* Up next */}
          <Card className="overflow-hidden">
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <span>Up next</span>
                  {data.upcoming.total > 0 ? (
                    <span className="rounded-full bg-ink/[0.07] px-2 py-0.5 font-mono text-[11px] font-medium tabular text-ink-soft">
                      {formatNumber(data.upcoming.total)}
                    </span>
                  ) : null}
                </span>
              }
              description="Your next scheduled messages, in the order they'll go out."
              action={
                <Link
                  to="/app/queue"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-soft transition hover:bg-ink/[0.06] hover:text-ink"
                >
                  View queue <ArrowRight className="size-3.5" />
                </Link>
              }
            />
            {data.upcoming.items.length === 0 ? (
              <EmptyState
                className="border-t border-line-soft py-10"
                icon={<CalendarClock className="size-5" />}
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
        </div>

        {/* Secondary right column: Numbers + Recent feed */}
        <div className="min-w-0 space-y-5">
          {/* Numbers */}
          <Card className="overflow-hidden">
            <CardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <span>Your numbers</span>
                  <span className="font-mono text-[11.5px] font-normal tabular text-ink-mute">
                    {counts.connectedAccounts}/{quota.accounts.limit} live
                  </span>
                </span>
              }
              action={
                <Link
                  to="/app/accounts"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-soft transition hover:bg-ink/[0.06] hover:text-ink"
                >
                  Manage <ArrowRight className="size-3.5" />
                </Link>
              }
            />
            {data.accounts.length === 0 ? (
              <div className="flex flex-col items-center gap-3 border-t border-line-soft px-5 py-7 text-center">
                <span className="flex size-10 items-center justify-center rounded-xl border border-line-soft bg-ink/[0.04] text-ink-mute">
                  <Smartphone className="size-4.5" />
                </span>
                <div className="text-[14px] text-ink-mute">No WhatsApp numbers connected yet.</div>
                <Link to="/app/accounts" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                  <Plus className="size-3.5" /> Connect a number
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.accounts.map((a) => {
                  const isConnected = a.status === "connected";
                  const isPairing = a.status === "pairing";
                  return (
                    <li key={a.id}>
                      <Link
                        to={`/app/accounts/${a.id}`}
                        className="group flex items-center gap-3 px-5 py-3.5 transition hover:bg-ink/[0.035]"
                      >
                        <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-line-soft bg-ink/[0.04] text-ink-soft">
                          <Smartphone className="size-4" />
                          <span
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-surface",
                              isConnected
                                ? "bg-lime"
                                : isPairing
                                  ? "bg-warn"
                                  : "bg-ink-mute/70",
                            )}
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-ink">{a.label}</div>
                          <div className="mt-0.5 truncate font-mono text-[12px] text-ink-mute">
                            {a.phone ? displayPhone(a.phone) : "Phone not set"} · {a.pacingSeconds}s
                          </div>
                          {!isConnected && a.lastError ? (
                            <div className="mt-0.5 truncate text-[12px] text-danger/90">{a.lastError}</div>
                          ) : null}
                        </div>
                        <StatusBadge status={a.status} kind="account" className="shrink-0 text-[12.5px]" />
                      </Link>
                    </li>
                  );
                })}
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
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-soft transition hover:bg-ink/[0.06] hover:text-ink"
                >
                  All history <ArrowRight className="size-3.5" />
                </Link>
              }
            />
            {data.recentMessages.length === 0 ? (
              <div className="flex flex-col items-center gap-2 border-t border-line-soft px-5 py-8 text-center">
                <Send className="size-4.5 text-ink-mute" />
                <div className="text-[14px] text-ink-mute">
                  Messages you send and replies you receive will show up here.
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.recentMessages.slice(0, 6).map((m) => {
                  const inbound = m.direction === "inbound";
                  const phone = inbound ? displayPhone(m.fromPhone || m.toPhone) : displayPhone(m.toPhone);
                  return (
                    <li key={m.id}>
                      <Link
                        to="/app/history"
                        className="flex items-start gap-3 px-5 py-3 transition hover:bg-ink/[0.035]"
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-line-soft",
                            inbound
                              ? "bg-ink/[0.09] text-ink"
                              : "bg-ink/[0.04] text-ink-soft",
                          )}
                          aria-hidden="true"
                        >
                          {inbound ? <Inbox className="size-3.5" /> : <ArrowUpRight className="size-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[14px] font-medium text-ink">{phone}</span>
                            <span className="shrink-0 font-mono text-[11.5px] tabular text-ink-mute">
                              {formatTimeAgo(m.createdAt)}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-[13px] text-ink-soft">
                            {m.body || (m.kind && m.kind !== "text" ? `[${m.kind}]` : "—")}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="truncate text-[12px] text-ink-mute">
                              {m.accountLabel || (inbound ? "Inbound" : "Outbound")}
                            </span>
                            <StatusBadge status={m.status} kind="message" className="shrink-0 text-[12px]" />
                          </div>
                        </div>
                      </Link>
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

/* --------------------------------------------------------- Activity chart */

function activityDateLabel(key: string, includeYear = false): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1, 12));
  if (Number.isNaN(date.getTime())) return key;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  }).format(date);
}

function niceAxisMax(value: number): number {
  const target = Math.max(value, 4);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  for (const mult of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    const candidate = Math.ceil(mult * magnitude);
    if (candidate >= target && candidate % 2 === 0) return candidate;
  }
  return Math.ceil(target / 2) * 2;
}

function OverviewActivityCard({ data }: { data: OverviewResponse }) {
  const activity = data.activity ?? [];
  const [range, setRange] = React.useState<14 | 30 | 90>(30);
  const [activeDate, setActiveDate] = React.useState<string | null>(null);

  const days = React.useMemo(() => activity.slice(-range), [activity, range]);

  const totals = React.useMemo(() => {
    let sent = 0;
    let delivered = 0;
    let replies = 0;
    let failed = 0;
    for (const day of days) {
      sent += day.sent;
      delivered += day.delivered;
      replies += day.replies;
      failed += day.failed;
    }
    return { sent, delivered, replies, failed, total: sent + replies + failed };
  }, [days]);

  const maxDayTotal = React.useMemo(
    () => days.reduce((max, day) => Math.max(max, day.sent + day.replies + day.failed), 0),
    [days],
  );
  const yMax = niceAxisMax(maxDayTotal);
  const deliveryPct = totals.sent > 0 ? Math.round((totals.delivered / totals.sent) * 100) : null;
  const activeDay = activeDate ? days.find((d) => d.date === activeDate) ?? null : null;

  const axisDates = React.useMemo(() => {
    if (days.length === 0) return [];
    if (days.length <= 4) return days.map((d) => d.date);
    const idxs = [
      0,
      Math.round((days.length - 1) / 3),
      Math.round(((days.length - 1) * 2) / 3),
      days.length - 1,
    ];
    return Array.from(new Set(idxs)).map((i) => days[i]!.date);
  }, [days]);

  return (
    <Card className="overflow-hidden p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-ink">
              Message activity
            </h2>
            {deliveryPct !== null ? (
              <span className="rounded-full bg-info/12 px-2 py-0.5 font-mono text-[11px] font-medium tabular text-info">
                {deliveryPct}% delivered
              </span>
            ) : null}
          </div>

          <div className="mt-1 min-h-[20px] text-[13px] text-ink-mute">
            {activeDay ? (
              activeDay.sent + activeDay.replies + activeDay.failed === 0 ? (
                <span>
                  <span className="font-medium text-ink">{activityDateLabel(activeDay.date, true)}</span> — no
                  messages
                </span>
              ) : (
                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span className="font-medium text-ink">{activityDateLabel(activeDay.date, true)}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-1.5 rounded-full bg-brand-bright" aria-hidden="true" />
                    <span className="font-mono tabular text-ink">{formatNumber(activeDay.sent)}</span> sent
                    {activeDay.delivered > 0 ? ` (${formatNumber(activeDay.delivered)} delivered)` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-1.5 rounded-full bg-info" aria-hidden="true" />
                    <span className="font-mono tabular text-ink">{formatNumber(activeDay.replies)}</span>{" "}
                    {activeDay.replies === 1 ? "reply" : "replies"}
                  </span>
                  {activeDay.failed > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-danger">
                      <span className="size-1.5 rounded-full bg-danger" aria-hidden="true" />
                      <span className="font-mono tabular">{formatNumber(activeDay.failed)}</span> failed
                    </span>
                  ) : null}
                </span>
              )
            ) : totals.total > 0 ? (
              <span>
                Last {range} days —{" "}
                <span className="font-mono font-medium tabular text-ink">{formatNumber(totals.sent)}</span> sent ·{" "}
                <span className="font-mono font-medium tabular text-ink">{formatNumber(totals.replies)}</span>{" "}
                {totals.replies === 1 ? "reply" : "replies"}
                {totals.failed > 0 ? (
                  <>
                    {" "}
                    · <span className="font-mono font-medium tabular text-danger">{formatNumber(totals.failed)}</span>{" "}
                    failed
                  </>
                ) : null}
              </span>
            ) : (
              <span>Daily sends and replies over the last {range} days.</span>
            )}
          </div>
        </div>

        <div
          className="inline-flex shrink-0 self-start rounded-full bg-ink/[0.06] p-0.5"
          role="tablist"
          aria-label="Activity range"
        >
          {([14, 30, 90] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              onClick={() => {
                setRange(r);
                setActiveDate(null);
              }}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition",
                range === r
                  ? "bg-surface-raised text-ink ring-1 ring-ink/[0.08]"
                  : "text-ink-mute hover:text-ink-soft",
              )}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      {/* Stacked bar plot — green = sent, blue = replies, red = failed */}
      <div className="mt-5 flex gap-3">
        <div
          className="flex h-[156px] w-7 shrink-0 flex-col justify-between text-right font-mono text-[10.5px] leading-none tabular text-ink-mute"
          aria-hidden="true"
        >
          <span>{formatNumber(yMax)}</span>
          <span>{formatNumber(yMax / 2)}</span>
          <span>0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-[156px]">
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
              <div className="border-t border-dashed border-line-soft" />
              <div className="border-t border-dashed border-line-soft" />
              <div className="border-t border-line" />
            </div>

            <div
              className={cn(
                "relative z-[1] flex h-full items-end",
                range === 14 ? "gap-1.5" : range === 30 ? "gap-[3px]" : "gap-[1.5px]",
              )}
              onMouseLeave={() => setActiveDate(null)}
            >
              {days.map((day) => {
                const total = day.sent + day.replies + day.failed;
                const isSelected = activeDate === day.date;
                const dimmed = activeDate !== null && !isSelected;
                const heightPct = total > 0 ? Math.max(3, Math.min(100, (total / yMax) * 100)) : 0;
                const sentPct = total > 0 ? (day.sent / total) * 100 : 0;
                const repliesPct = total > 0 ? (day.replies / total) * 100 : 0;
                const ariaSummary =
                  total === 0
                    ? `${activityDateLabel(day.date, true)}: no messages`
                    : `${activityDateLabel(day.date, true)}: ${day.sent} sent, ${day.replies} replies, ${day.failed} failed`;

                return (
                  <button
                    key={day.date}
                    type="button"
                    aria-label={ariaSummary}
                    onMouseEnter={() => setActiveDate(day.date)}
                    onFocus={() => setActiveDate(day.date)}
                    onBlur={() => setActiveDate((curr) => (curr === day.date ? null : curr))}
                    onClick={() => setActiveDate((curr) => (curr === day.date ? null : day.date))}
                    className={cn(
                      "group flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-brand-bright",
                      isSelected ? "bg-ink/[0.07]" : "hover:bg-ink/[0.035]",
                    )}
                  >
                    {total > 0 ? (
                      <div
                        className={cn(
                          "flex w-full max-w-[18px] flex-col-reverse overflow-hidden rounded-t-[3px] transition-opacity",
                          dimmed ? "opacity-45" : "opacity-100",
                          isSelected && "ring-1 ring-ink/25",
                        )}
                        style={{ height: `${heightPct}%` }}
                      >
                        {day.failed > 0 ? (
                          <div className="w-full bg-danger/85" style={{ height: `${(day.failed / total) * 100}%` }} />
                        ) : null}
                        {day.replies > 0 ? (
                          <div className="w-full bg-info" style={{ height: `${repliesPct}%` }} />
                        ) : null}
                        {day.sent > 0 ? (
                          <div className="w-full bg-brand-bright" style={{ height: `${sentPct}%` }} />
                        ) : null}
                      </div>
                    ) : (
                      <div className="h-[2px] w-full max-w-[18px] rounded-full bg-ink/[0.07]" />
                    )}
                  </button>
                );
              })}
            </div>

            {totals.total === 0 ? (
              <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center">
                <div className="pointer-events-auto flex flex-col items-center gap-1 rounded-xl border border-line-soft bg-surface/90 px-4 py-2.5 text-center backdrop-blur-xs">
                  <div className="text-[13px] font-medium text-ink-soft">
                    No activity in the last {range} days
                  </div>
                  <Link
                    to="/app/schedule"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-ink transition hover:text-ink-soft"
                  >
                    Schedule your first message <ArrowRight className="size-3" />
                  </Link>
                </div>
              </div>
            ) : null}
          </div>

          <div
            className="mt-2 flex items-center justify-between font-mono text-[11px] tabular text-ink-mute"
            aria-hidden="true"
          >
            {axisDates.map((date, idx) => (
              <span key={date}>
                {idx === axisDates.length - 1 ? "Today" : activityDateLabel(date)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-soft">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-brand-bright" aria-hidden="true" />
            Sent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-info" aria-hidden="true" />
            Replies
          </span>
          {totals.failed > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-danger/85" aria-hidden="true" />
              Failed
            </span>
          ) : null}
        </div>

        {totals.failed > 0 ? (
          <Link
            to="/app/queue?tab=attention"
            className="inline-flex items-center gap-1 font-medium text-danger/90 transition hover:text-danger"
          >
            {formatNumber(totals.failed)} failed in {range}d <ArrowRight className="size-3" />
          </Link>
        ) : (
          <span className="text-ink-mute">Select a day for details</span>
        )}
      </div>
    </Card>
  );
}

/* ----------------------------------------------------------- Upcoming row */

function UpcomingRow({ item, tz }: { item: ScheduledItem; tz: string }) {
  const recipient = item.contactName || displayPhone(item.toPhone);
  return (
    <li>
      <Link
        to={`/app/queue?tab=all&highlight=${item.id}`}
        className="group flex items-center gap-3.5 px-5 py-3.5 transition hover:bg-ink/[0.035] sm:px-6"
      >
        <div className="w-[78px] shrink-0">
          <div className="text-[12.5px] font-medium text-ink-mute">
            {scheduleDayLabel(item.scheduledFor, tz)}
          </div>
          <div className="mt-1 flex items-center gap-1 font-mono text-[13px] font-medium tabular text-ink">
            <Clock3 className="size-3 text-ink-mute" />
            {scheduleClock(item.scheduledFor, tz)}
          </div>
        </div>

        <Avatar name={recipient} size="sm" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-sm font-medium text-ink">{recipient}</span>
            {item.contactName ? (
              <span className="font-mono text-[12.5px] text-ink-mute">{displayPhone(item.toPhone)}</span>
            ) : null}
          </div>
          <div className="mt-0.5 line-clamp-1 text-[13px] text-ink-soft">
            {item.body || (item.mediaKind ? `[${item.mediaKind} attachment]` : "—")}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {item.mediaFilename ? (
              <MediaChip
                filename={item.mediaFilename}
                kind={item.mediaKind}
                size={item.mediaSize}
                className="py-0.5 text-[12px]"
              />
            ) : null}
            <span className="text-[12px] text-ink-mute">{item.accountLabel || "WhatsApp"}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex flex-col items-end gap-1">
            <StatusBadge status={item.status} kind="scheduled" className="text-[12.5px]" />
            {item.status === "paused" && item.accountStatus !== "connected" ? (
              <Status tone="amber" icon={WifiOff} className="text-[12px]">
                Number offline
              </Status>
            ) : null}
          </div>
          <ChevronRight
            className="size-4 text-ink-mute opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  );
}

/* ------------------------------------------------------------- Onboarding */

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
          <div className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[12px] font-medium text-ink-soft">
            Getting started
          </div>
          <h2 className="mt-2.5 max-w-xl font-display text-[24px] font-semibold leading-[1.18] tracking-[-0.03em] text-ink sm:text-[26px]">
            Get your first message scheduled in about five minutes.
          </h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ink-soft">
            Three quick steps and you&apos;re set. The Starter plan is free and includes 50 messages every month.
          </p>
        </div>
        <Link to="/app/accounts" className={buttonClasses({ variant: "primary", className: "shrink-0" })}>
          Connect a number <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <ol className="grid divide-y divide-line-soft border-t border-line-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {ONBOARDING_STEPS.map((step) => (
          <li key={step.n} className="p-5 sm:p-6">
            <span className="inline-flex rounded-md bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[11.5px] font-medium text-ink-soft">
              {step.n}
            </span>
            <h3 className="mt-2.5 text-[15px] font-semibold text-ink">{step.title}</h3>
            <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft bg-ink/[0.025] px-6 py-3 text-[13px] text-ink-mute">
        <span>Your first 50 messages every month are on us — no card needed.</span>
        <Link
          to="/app/contacts"
          className="inline-flex items-center gap-1 font-medium text-ink transition hover:text-brand-bright"
        >
          Or add a contact first <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </Card>
  );
}
