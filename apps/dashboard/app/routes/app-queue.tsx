import * as React from "react";
import { ScheduledActions } from "~/components/scheduled-actions";
import { Link, useLoaderData, useSearchParams, type LoaderFunctionArgs } from "react-router";
import {
  AlertTriangle,
  CalendarClock,
  Clock3,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
  XCircle,
} from "lucide-react";
import { api, buildQuery, errorMessage, isAbort } from "~/lib/api";
import { useInterval } from "~/lib/hooks";
import type { ScheduledItem } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import {
  displayPhone,
  formatFullDateTime,
  formatScheduleTime,
  formatTimeAgo,
  scheduleClock,
  scheduleDayLabel,
} from "~/lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  StatusBadge,
  buttonClasses,
} from "~/components/ui";
import { DetailRow, LoadError, MediaChip } from "~/components/app-bits";
import { useToast } from "~/components/Toast";
import { cn } from "~/lib/utils";

export function meta() {
  return [{ title: "Messages — PaceSend" }];
}

const TABS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "attention", label: "Needs attention" },
  { key: "sent", label: "Sent" },
  { key: "canceled", label: "Canceled" },
  { key: "all", label: "All" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function tabFromParam(raw: string | null): TabKey {
  return TABS.some((t) => t.key === raw) ? (raw as TabKey) : "upcoming";
}

export async function loader({ request }: LoaderFunctionArgs) {
  const tab = tabFromParam(new URL(request.url).searchParams.get("tab"));
  try {
    const query = buildQuery({ ...paramsForTab(tab), limit: 100 });
    const res = await serverApi<{ items: ScheduledItem[]; total: number }>(request, `/scheduled${query}`);
    return { tab, items: res.items, total: res.total, error: null as string | null };
  } catch (err) {
    if (err instanceof ServerApiError) return { tab, items: [] as ScheduledItem[], total: 0, error: err.message };
    throw err;
  }
}

function paramsForTab(tab: TabKey) {
  switch (tab) {
    case "upcoming":
      return { view: "upcoming" as const };
    case "attention":
      return { status: "failed,unknown" };
    case "sent":
      return { status: "sent" };
    case "canceled":
      return { status: "canceled" };
    default:
      return {};
  }
}

export function shouldRevalidate({
  currentUrl,
  nextUrl,
}: {
  currentUrl: URL;
  nextUrl: URL;
}) {
  // Only a tab change needs a new queue query. Highlight-only URL changes are
  // handled in the client (scroll + fetch the single highlighted message).
  if (currentUrl.pathname !== nextUrl.pathname) return true;
  return tabFromParam(currentUrl.searchParams.get("tab")) !== tabFromParam(nextUrl.searchParams.get("tab"));
}

function emptyCopy(tab: TabKey): { title: string; description: string } {
  switch (tab) {
    case "upcoming":
      return {
        title: "No messages scheduled",
        description: "Schedule a reminder, receipt or follow-up and it will wait here until the right moment.",
      };
    case "attention":
      return {
        title: "Nothing needs attention",
        description: "Messages that fail or have an unclear outcome land here so you can decide what to do next.",
      };
    case "sent":
      return {
        title: "No sent messages yet",
        description: "Once a scheduled message goes out, you'll find it here.",
      };
    case "canceled":
      return {
        title: "Nothing canceled",
        description: "Messages you cancel before they send are kept here for your records.",
      };
    default:
      return {
        title: "No messages yet",
        description: "Write your first message and choose when it should go out.",
      };
  }
}

function canSendNow(item: ScheduledItem) {
  return (item.status === "scheduled" || item.status === "paused") && item.accountStatus === "connected" && item.jobStatus !== "processing";
}

function canCancel(item: ScheduledItem) {
  return !["sent", "failed", "canceled", "unknown"].includes(item.status) && item.jobStatus !== "processing";
}

function canRetry(item: ScheduledItem) {
  return item.status === "failed";
}

function rowNote(item: ScheduledItem): { tone: "danger" | "warn" | "muted"; text: string } | null {
  if (item.status === "failed") {
    return { tone: "danger", text: item.failureReason || item.jobLastError || "Sending failed." };
  }
  if (item.status === "unknown") {
    return {
      tone: "danger",
      text: "Outcome unclear — check the chat on your phone before rescheduling. We never auto-retry these.",
    };
  }
  if (item.status === "paused") {
    if (item.accountStatus && item.accountStatus !== "connected" && item.accountStatus !== "paused") {
      return { tone: "warn", text: `${item.accountLabel || "Your number"} is not connected. Reconnect to send this.` };
    }
    return { tone: "warn", text: item.failureReason || item.jobLastError || "Paused." };
  }
  if (item.jobStatus === "retry" && item.jobNextAttemptAt) {
    return {
      tone: "warn",
      text: `Retrying (attempt ${item.jobAttempts ?? 0} of ${item.jobMaxAttempts ?? 4}) — next try ${formatTimeAgo(item.jobNextAttemptAt)}.${item.jobLastError ? ` ${item.jobLastError}` : ""}`,
    };
  }
  if (item.status === "processing") return { tone: "muted", text: "Sending now…" };
  if (item.contactOptedOut) return { tone: "warn", text: "Recipient is opted out." };
  if (item.status === "canceled") return { tone: "muted", text: item.failureReason || "Canceled" };
  return null;
}

export default function QueuePage() {
  const { me, refresh } = useWorkspace();
  const toast = useToast();
  const initialData = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabFromParam(searchParams.get("tab"));
  const highlight = searchParams.get("highlight");
  const tz = me.workspace.timezone || "UTC";

  const [items, setItems] = React.useState<ScheduledItem[]>(() => initialData.items);
  const [total, setTotal] = React.useState(initialData.total);
  const [error, setError] = React.useState<string | null>(() => initialData.error);
  const [refreshing, setRefreshing] = React.useState(false);
  const [detail, setDetail] = React.useState<ScheduledItem | null>(null);
  const [busy, setBusy] = React.useState<{ id: string; action: "send" | "cancel" | "retry" } | null>(null);
  const [confirmCancel, setConfirmCancel] = React.useState<ScheduledItem | null>(null);
  const missingChecked = React.useRef<string | null>(null);
  const tabRef = React.useRef(tab);
  tabRef.current = tab;
  const tabStripRef = React.useRef<HTMLDivElement | null>(null);
  const activeTabRef = React.useRef<HTMLButtonElement | null>(null);
  const [tabFade, setTabFade] = React.useState({ left: false, right: false });

  const syncTabFade = React.useCallback(() => {
    const el = tabStripRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setTabFade({
      left: max > 1 && el.scrollLeft > 2,
      right: max > 1 && el.scrollLeft < max - 2,
    });
  }, []);

  // Keep the selected tab visible when it changes or the viewport resizes.
  React.useEffect(() => {
    const strip = tabStripRef.current;
    const active = activeTabRef.current;
    if (!strip || !active) return;
    const stripRect = strip.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    if (activeRect.left < stripRect.left || activeRect.right > stripRect.right) {
      const target = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
      strip.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    }
    syncTabFade();
  }, [tab, syncTabFade]);

  React.useEffect(() => {
    window.addEventListener("resize", syncTabFade);
    syncTabFade();
    return () => window.removeEventListener("resize", syncTabFade);
  }, [syncTabFade]);

  const load = React.useCallback(async (mode: "retry" | "silent" | "manual", signal?: AbortSignal) => {
    const activeTab = tabRef.current;
    if (mode === "manual") setRefreshing(true);
    try {
      const query = buildQuery({ ...paramsForTab(activeTab), limit: 100 });
      const res = await api<{ items: ScheduledItem[]; total: number }>(`/scheduled${query}`, { signal });
      if (tabRef.current !== activeTab) return;
      setItems(res.items);
      setTotal(res.total);
      setError(null);
    } catch (err) {
      if (isAbort(err)) return;
      if (mode !== "silent") setError(errorMessage(err, "Couldn't load your messages."));
    } finally {
      if (mode === "manual") setRefreshing(false);
    }
  }, []);

  // Route loader data drives the initial SSR render and tab changes.
  React.useEffect(() => {
    setItems(initialData.items);
    setTotal(initialData.total);
    setError(initialData.error);
  }, [initialData]);

  React.useEffect(() => {
    setDetail((prev) => (prev && tab === "all" ? prev : null));
  }, [tab]);

  useInterval(() => {
    if (!busy && !confirmCancel && !detail) void load("silent");
  }, 8000);

  // Scroll the highlighted row into view.
  React.useEffect(() => {
    if (!highlight) return;
    const t = window.setTimeout(() => {
      document.getElementById(`item-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 180);
    return () => window.clearTimeout(t);
  }, [highlight, items]);

  // If the highlighted message isn't in the current list, fetch it and open its details.
  React.useEffect(() => {
    if (!highlight) return;
    if (items.some((i) => i.id === highlight)) return;
    if (missingChecked.current === highlight) return;
    missingChecked.current = highlight;
    api<{ scheduled: ScheduledItem }>(`/scheduled/${encodeURIComponent(highlight)}`)
      .then((res) => setDetail(res.scheduled))
      .catch(() => {
        // Message may belong to another workspace or no longer exist; stay on the list.
      });
  }, [highlight, items]);

  function selectTab(next: TabKey) {
    if (next === tab) return;
    const params = new URLSearchParams();
    if (next !== "upcoming") params.set("tab", next);
    setSearchParams(params, { replace: true });
    setDetail(null);
  }

  function applyUpdate(updated: ScheduledItem) {
    setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    setDetail((prev) => (prev && prev.id === updated.id ? updated : prev));
    void refresh();
  }

  async function runAction(item: ScheduledItem, action: "send" | "cancel" | "retry") {
    setBusy({ id: item.id, action });
    try {
      const path = action === "send" ? "send-now" : action;
      const res = await api<{ scheduled: ScheduledItem }>(`/scheduled/${item.id}/${path}`, { method: "POST" });
      const updated = res.scheduled;
      if (action === "cancel") {
        toast.success("Message canceled.");
        setConfirmCancel(null);
        applyUpdate(updated);
        if (tab === "upcoming") {
          setItems((prev) => prev.filter((it) => it.id !== updated.id));
          setTotal((t) => Math.max(0, t - 1));
        } else {
          void load("silent");
        }
        setDetail((prev) => (prev && prev.id === updated.id ? null : prev));
      } else if (action === "send") {
        toast.success("Sending now — it will go out on the next tick.");
        applyUpdate(updated);
        void load("silent");
      } else {
        toast.success("Message queued to retry.");
        applyUpdate(updated);
        if (tab === "attention") setDetail(null);
        void load("silent");
      }
    } catch (err) {
      toast.error(errorMessage(err, "That action couldn't be completed."));
    } finally {
      setBusy(null);
    }
  }

  const anyDisconnectedPaused =
    tab === "upcoming" && items.some((i) => i.status === "paused" && i.accountStatus && i.accountStatus !== "connected");
  const empty = emptyCopy(tab);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Everything waiting to send, plus anything that needs your decision. Upcoming messages are sent one at a time, in order, with a safe gap between them."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load("manual")} loading={refreshing}>
              {!refreshing ? <RefreshCw className="size-4" /> : null}
              Refresh
            </Button>
            <Link to="/app/schedule" className={buttonClasses({ variant: "primary" })}>
              <Plus className="size-4" strokeWidth={2.4} /> New post
            </Link>
          </>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 sm:flex-1">
          <div
            ref={tabStripRef}
            onScroll={syncTabFade}
            role="tablist"
            aria-label="Message filters"
            className="no-scrollbar -mx-1 flex snap-x gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 sm:mx-0"
          >
            {TABS.map((t) => {
              const active = t.key === tab;
              return (
                <Button
                  key={t.key}
                  ref={active ? activeTabRef : undefined}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  variant={active ? "light" : "ghost"}
                  size="sm"
                  onClick={() => selectTab(t.key)}
                  className={cn(
                    "h-auto min-h-9 shrink-0 snap-start gap-1.5 rounded-full px-3 py-1.5 text-[14.5px] font-semibold sm:text-[15px]",
                    active && "shadow-sm",
                  )}
                >
                {t.label}
                {t.key === "upcoming" && me.usage.pendingScheduled > 0 ? (
                  <span className={cn("rounded-[5px] px-1.5 py-0.5 font-mono text-[11.5px] tabular", active ? "bg-black/10 text-[#0e0e0e]" : "bg-paper-deep text-ink-soft")}>
                    {me.usage.pendingScheduled}
                  </span>
                ) : null}
                </Button>
              );
            })}
          </div>
          {tabFade.left ? (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-1 left-0 w-8 rounded-l-full bg-gradient-to-r from-paper-deep to-transparent sm:hidden"
            />
          ) : null}
          {tabFade.right ? (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-1 right-0 w-10 rounded-r-full bg-gradient-to-l from-surface via-surface/85 to-transparent sm:hidden"
            />
          ) : null}
        </div>
        {!error ? (
          <span className="text-[14.5px] text-ink-mute">
            {total.toLocaleString()} message{total === 1 ? "" : "s"}
            {total > items.length ? ` · showing latest ${items.length}` : ""}
          </span>
        ) : null}
      </div>

      {anyDisconnectedPaused ? (
        <Alert
          tone="warn"
          title="Some messages are paused because a number is offline"
          action={
            <Link to="/app/accounts" className={buttonClasses({ variant: "secondary", size: "sm", className: "border-warn/30 bg-white/[0.06] text-[#fde68a]" })}>
              Reconnect number
            </Link>
          }
        >
          Paused messages keep their place. Reconnect within 10 minutes and they resume automatically; after that they&apos;re marked not sent so
          nothing goes out unexpectedly late.
        </Alert>
      ) : null}

      {error ? (
        <LoadError message={error} onRetry={() => void load("retry")} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarClock className="size-5" />}
            title={empty.title}
            description={empty.description}
            action={
              tab === "upcoming" || tab === "all" ? (
                <Link to="/app/schedule" className={buttonClasses({ variant: "primary", size: "sm" })}>
                  <Plus className="size-3.5" /> New post
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line-soft">
            {items.map((item) => (
              <QueueRow
                key={item.id}
                item={item}
                tz={tz}
                highlighted={item.id === highlight}
                busy={busy?.id === item.id ? busy.action : null}
                onOpen={() => setDetail(item)}
                onSend={() => void runAction(item, "send")}
                onRetry={() => void runAction(item, "retry")}
                onCancel={() => setConfirmCancel(item)}
              />
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={!!confirmCancel}
        onClose={() => (busy ? undefined : setConfirmCancel(null))}
        onConfirm={() => {
          if (confirmCancel) void runAction(confirmCancel, "cancel");
        }}
        title="Cancel this message?"
        description={
          confirmCancel ? (
            <>
              The message to <span className="font-semibold text-ink">{confirmCancel.contactName || displayPhone(confirmCancel.toPhone)}</span> will
              not be sent. You can&apos;t undo a cancellation, but you can always schedule a new message.
            </>
          ) : null
        }
        confirmLabel="Cancel message"
        cancelLabel="Keep it"
        tone="danger"
        loading={busy?.action === "cancel"}
      />

      <MessageDetailModal
        item={detail}
        tz={tz}
        busy={busy && detail && busy.id === detail.id ? busy.action : null}
        onClose={() => setDetail(null)}
        onSend={() => detail && void runAction(detail, "send")}
        onRetry={() => detail && void runAction(detail, "retry")}
        onCancel={() => detail && setConfirmCancel(detail)}
        onChanged={() => { setDetail(null); void load("manual"); }}
      />
    </div>
  );
}

function QueueRow({
  item,
  tz,
  highlighted,
  busy,
  onOpen,
  onSend,
  onRetry,
  onCancel,
}: {
  item: ScheduledItem;
  tz: string;
  highlighted: boolean;
  busy: "send" | "cancel" | "retry" | null;
  onOpen: () => void;
  onSend: () => void;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const note = rowNote(item);
  const recipient = item.contactName || displayPhone(item.toPhone);
  return (
    <li
      id={`item-${item.id}`}
      className={cn("relative px-4 py-4 transition sm:px-5", highlighted ? "bg-brand-soft/25 ring-2 ring-inset ring-brand-bright/45" : "hover:bg-paper/40")}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
        <Button
          type="button"
          variant="ghost"
          onClick={onOpen}
          className="flex h-auto min-w-0 flex-1 items-start justify-start gap-3.5 whitespace-normal rounded-2xl px-0 py-0 text-left font-normal hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 sm:gap-4"
        >
          <div className="w-[82px] shrink-0 pt-0.5">
            <div className="text-[13.5px] font-medium text-ink-mute">{scheduleDayLabel(item.scheduledFor, tz)}</div>
            <div className="mt-0.5 flex items-center gap-1 text-[15.5px] font-semibold text-ink tabular">
              <Clock3 className="size-3.5 text-ink-mute" />
              {scheduleClock(item.scheduledFor, tz)}
            </div>
            <div className="mt-1 text-[13px] text-ink-mute">created {formatTimeAgo(item.createdAt)}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate text-[16px] font-semibold text-ink">{recipient}</span>
              {item.contactName ? <span className="text-[14px] text-ink-mute">{displayPhone(item.toPhone)}</span> : null}
              {item.source === "api" ? (
                <Badge tone="slate" className="font-mono text-[11px] uppercase tracking-[0.06em]">
                  API
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink-soft">
              {item.body || (item.mediaKind ? `[${item.mediaKind} attachment]` : "—")}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {item.mediaFilename ? <MediaChip filename={item.mediaFilename} kind={item.mediaKind} size={item.mediaSize} /> : null}
              <span className="inline-flex items-center gap-1 text-[13.5px] text-ink-mute">
                <Smartphone className="size-3" /> {item.accountLabel || "WhatsApp"}
              </span>
            </div>
            {note ? (
              <div
                className={cn(
                  "mt-2 flex items-start gap-1.5 text-[14px] leading-snug",
                  note.tone === "danger" ? "text-danger" : note.tone === "warn" ? "text-warn" : "text-ink-mute",
                )}
              >
                <Info className="mt-0.5 size-3.5 shrink-0" />
                <span>{note.text}</span>
              </div>
            ) : null}
          </div>
        </Button>

        <div className="flex shrink-0 flex-row items-center justify-between gap-2 pl-[96px] sm:flex-col sm:items-end sm:justify-start sm:pl-0">
          <StatusBadge status={item.status} kind="scheduled" />
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {canSendNow(item) ? (
              <Button size="sm" variant="secondary" loading={busy === "send"} disabled={!!busy} onClick={onSend}>
                {busy !== "send" ? <Send className="size-3.5" /> : null}
                Send now
              </Button>
            ) : null}
            {canRetry(item) ? (
              <Button size="sm" variant="secondary" loading={busy === "retry"} disabled={!!busy} onClick={onRetry}>
                {busy !== "retry" ? <RotateCcw className="size-3.5" /> : null}
                Retry
              </Button>
            ) : null}
            {canCancel(item) ? (
              <Button size="sm" variant="ghost" loading={busy === "cancel"} disabled={!!busy} onClick={onCancel} className="text-ink-mute hover:text-danger">
                {busy !== "cancel" ? <XCircle className="size-3.5" /> : null}
                Cancel
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onOpen}
              className="h-auto rounded-full px-2.5 py-1 text-[14px] font-semibold text-ink-soft hover:bg-white/[0.06] hover:text-white"
            >
              Details
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

function MessageDetailModal({
  item,
  tz,
  busy,
  onClose,
  onSend,
  onRetry,
  onCancel,
  onChanged,
}: {
  item: ScheduledItem | null;
  tz: string;
  busy: "send" | "cancel" | "retry" | null;
  onClose: () => void;
  onSend: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onChanged: () => void;
}) {
  if (!item) return null;
  const recipient = item.contactName || displayPhone(item.toPhone);
  return (
    <Modal
      open={!!item}
      onClose={onClose}
      size="lg"
      title="Message details"
      description={`To ${recipient}${item.contactName ? ` · ${displayPhone(item.toPhone)}` : ""}`}
      footer={
        <>
          {canCancel(item) ? (
            <Button variant="danger-soft" onClick={onCancel} loading={busy === "cancel"} disabled={!!busy}>
              <XCircle className="size-4" /> Cancel message
            </Button>
          ) : null}
          {canRetry(item) ? (
            <Button onClick={onRetry} loading={busy === "retry"} disabled={!!busy}>
              <RotateCcw className="size-4" /> Retry send
            </Button>
          ) : null}
          {canSendNow(item) ? (
            <Button onClick={onSend} loading={busy === "send"} disabled={!!busy}>
              <Send className="size-4" /> Send now
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {!busy && <ScheduledActions key={item.id} item={item} timezone={item.timezone || tz} kind="message" onChanged={onChanged} />}
        <div className="rounded-xl border border-white/[0.05] bg-paper/60 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[14px] font-medium text-ink-mute">Message</span>
            <StatusBadge status={item.status} kind="scheduled" />
          </div>
          {item.body ? (
            <p className="whitespace-pre-wrap break-words text-[16px] leading-relaxed text-ink">{item.body}</p>
          ) : (
            <p className="text-[15px] italic text-ink-mute">No text — attachment only.</p>
          )}
          {item.mediaFilename ? (
            <div className="mt-3">
              <MediaChip filename={item.mediaFilename} kind={item.mediaKind} size={item.mediaSize} />
            </div>
          ) : null}
        </div>

        {item.status === "unknown" ? (
          <Alert tone="danger" title="We don't know whether this message arrived">
            The gateway didn&apos;t confirm the result, so we never auto-retry to avoid sending a duplicate. Check the chat on your phone — if it
            wasn&apos;t delivered, schedule it again.
          </Alert>
        ) : null}

        <dl>
          <DetailRow label="Scheduled for">
            {formatScheduleTime(item.scheduledFor, tz)}
            <span className="block text-[13.5px] text-ink-mute">{formatFullDateTime(item.scheduledFor, tz)}</span>
          </DetailRow>
          <DetailRow label="Sending from">{item.accountLabel || "WhatsApp number"}{item.accountStatus ? ` (${item.accountStatus.replace(/_/g, " ")})` : ""}</DetailRow>
          <DetailRow label="Recipient">{recipient}{item.contactName ? ` · ${displayPhone(item.toPhone)}` : ""}</DetailRow>
          {item.sentAt ? <DetailRow label="Sent at">{formatScheduleTime(item.sentAt, tz)}</DetailRow> : null}
          {item.canceledAt ? <DetailRow label="Canceled at">{formatScheduleTime(item.canceledAt, tz)}</DetailRow> : null}
          {item.failureReason ? <DetailRow label="Reason">{item.failureReason}</DetailRow> : null}
          {item.jobLastError && item.jobLastError !== item.failureReason ? <DetailRow label="Last error">{item.jobLastError}</DetailRow> : null}
          {item.failureCode || item.jobLastErrorCode ? <DetailRow label="Error code" mono>{item.failureCode || item.jobLastErrorCode}</DetailRow> : null}
          {item.jobAttempts && item.jobAttempts > 0 ? (
            <DetailRow label="Attempts">
              {item.jobAttempts} of {item.jobMaxAttempts ?? 4}
              {item.jobOutcome ? ` · ${item.jobOutcome.replace(/_/g, " ")}` : ""}
            </DetailRow>
          ) : null}
          {item.jobStatus === "retry" && item.jobNextAttemptAt ? (
            <DetailRow label="Next attempt">{formatScheduleTime(item.jobNextAttemptAt, tz)}</DetailRow>
          ) : null}
          {item.jobGatewayMessageId ? <DetailRow label="Gateway message ID" mono>{item.jobGatewayMessageId}</DetailRow> : null}
          <DetailRow label="Created">{formatFullDateTime(item.createdAt, tz)} · {formatTimeAgo(item.createdAt)}</DetailRow>
          {item.contactId ? (
            <DetailRow label="Actions">
              <Link to={`/app/schedule?contactId=${item.contactId}`} className="font-semibold text-brand-bright hover:underline">
                Schedule a similar message
              </Link>
            </DetailRow>
          ) : null}
        </dl>
      </div>
    </Modal>
  );
}
