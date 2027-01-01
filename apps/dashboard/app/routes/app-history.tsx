import * as React from "react";
import { Link, useLoaderData, useSearchParams, type LoaderFunctionArgs } from "react-router";
import {
  ArrowDownLeft,
  ArrowUpRight,
  History,
  Inbox,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { api, buildQuery, errorMessage, isAbort } from "~/lib/api";
import { useDebounced } from "~/lib/hooks";
import type { Account, MessageRow } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import {
  displayPhone,
  formatFullDateTime,
  formatTimeAgo,
  formatTimeOnly,
} from "~/lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Status,
  StatusBadge,
} from "~/components/ui";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "~/components/shadcn/select";
import { DetailRow, LoadError, MediaKindIcon } from "~/components/app-bits";
import { cn } from "~/lib/utils";

export function meta() {
  return [{ title: "History — PaceSend" }];
}

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "sent", label: "Sent" },
  { value: "delivered", label: "Delivered" },
  { value: "read", label: "Read" },
  { value: "sending", label: "Sending" },
  { value: "failed", label: "Failed" },
  { value: "unknown", label: "Outcome unknown" },
  { value: "received", label: "Received" },
];

const PAGE_SIZE = 50;

function directionFromParam(raw: string | null): string {
  return raw === "inbound" || raw === "outbound" ? raw : "";
}

export function shouldRevalidate({
  currentUrl,
  nextUrl,
}: {
  currentUrl: URL;
  nextUrl: URL;
}) {
  // The direction param is also handled by the client-side filter loader; avoid
  // issuing both a server loader request and a direct API request for it.
  return currentUrl.pathname !== nextUrl.pathname;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const direction = directionFromParam(new URL(request.url).searchParams.get("direction"));
  try {
    const [accountsRes, messagesRes] = await Promise.all([
      serverApi<{ accounts: Account[] }>(request, "/accounts").catch(() => ({ accounts: [] as Account[] })),
      serverApi<{ messages: MessageRow[]; total: number }>(
        request,
        `/messages${buildQuery({ limit: PAGE_SIZE, offset: 0, direction })}`,
      ),
    ]);
    return {
      direction,
      accounts: accountsRes.accounts,
      messages: messagesRes.messages,
      total: messagesRes.total,
      error: null as string | null,
    };
  } catch (err) {
    if (err instanceof ServerApiError) {
      return {
        direction,
        accounts: [] as Account[],
        messages: [] as MessageRow[],
        total: 0,
        error: err.message,
      };
    }
    throw err;
  }
}

export default function HistoryPage() {
  const { me } = useWorkspace();
  const initialData = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tz = me.workspace.timezone || "UTC";
  const direction = directionFromParam(searchParams.get("direction"));

  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [status, setStatus] = React.useState("");
  const [accountId, setAccountId] = React.useState("");
  const [accounts, setAccounts] = React.useState<Account[]>(() => initialData.accounts);

  const [rows, setRows] = React.useState<MessageRow[]>(() => initialData.messages);
  const [total, setTotal] = React.useState(initialData.total);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(() => initialData.error);
  const [refreshing, setRefreshing] = React.useState(false);
  const [detail, setDetail] = React.useState<MessageRow | null>(null);
  const requestRef = React.useRef(0);

  const load = React.useCallback(
    async (mode: "filter" | "manual" | "more", signal?: AbortSignal) => {
      const reqId = ++requestRef.current;
      if (mode === "filter") {
        setLoading(true);
      } else if (mode === "manual") {
        setRefreshing(true);
      } else {
        setLoadingMore(true);
      }
      try {
        const offset = mode === "more" ? rows.length : 0;
        const query = buildQuery({
          limit: PAGE_SIZE,
          offset,
          direction,
          status,
          accountId,
          search: debouncedSearch.trim(),
        });
        const res = await api<{ messages: MessageRow[]; total: number }>(`/messages${query}`, { signal });
        if (reqId !== requestRef.current) return;
        setTotal(res.total);
        if (mode === "more") {
          setRows((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            return [...prev, ...res.messages.filter((m) => !seen.has(m.id))];
          });
        } else {
          setRows(res.messages);
        }
        setError(null);
      } catch (err) {
        if (isAbort(err)) return;
        if (reqId !== requestRef.current) return;
        if (mode !== "more") setError(errorMessage(err, "Couldn't load your message history."));
      } finally {
        if (reqId === requestRef.current) {
          if (mode === "filter") setLoading(false);
          if (mode === "manual") setRefreshing(false);
          if (mode === "more") setLoadingMore(false);
        }
      }
    },
    // rows.length intentionally read only when loading more; excluding it avoids refetch loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [direction, status, accountId, debouncedSearch],
  );

  const queryKey = buildQuery({
    limit: PAGE_SIZE,
    direction,
    status,
    accountId,
    search: debouncedSearch.trim(),
  });
  const loadedQueryRef = React.useRef(queryKey);
  React.useEffect(() => {
    if (loadedQueryRef.current === queryKey) return;
    loadedQueryRef.current = queryKey;
    const controller = new AbortController();
    void load("filter", controller.signal);
    return () => controller.abort();
  }, [queryKey, load]);

  function setDirection(next: string) {
    const params = new URLSearchParams();
    if (next) params.set("direction", next);
    setSearchParams(params, { replace: true });
  }

  const hasFilters = !!(debouncedSearch.trim() || status || accountId || direction);
  const filtered = !error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Message history"
        description="Every message you sent and every reply you received, with delivery status from WhatsApp."
        actions={
          <Button variant="secondary" onClick={() => void load("manual")} loading={refreshing}>
            {!refreshing ? <RefreshCw className="size-4" /> : null}
            Refresh
          </Button>
        }
      />

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-mute" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by phone number or message text"
              aria-label="Search messages"
              className="h-11 pl-11 pr-10"
            />
            {search ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 size-7 -translate-y-1/2 rounded-full p-0 text-ink-mute hover:bg-paper hover:text-ink"
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-11 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Direction">
              {[
                { value: "", label: "All" },
                { value: "outbound", label: "Sent" },
                { value: "inbound", label: "Received" },
              ].map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  variant={direction === opt.value ? "light" : "ghost"}
                  size="sm"
                  onClick={() => setDirection(opt.value)}
                  className="h-9 rounded-full px-3.5 text-[14.5px] font-semibold"
                >
                  {opt.label}
                </Button>
              ))}
            </div>
            <div className="w-[160px]">
              <UiSelect
                value={status || "__all__"}
                onValueChange={(value) => setStatus(value === "__all__" ? "" : value)}
              >
                <UiSelectTrigger aria-label="Filter by status" className="h-11 w-full rounded-full text-[15px]">
                  <UiSelectValue />
                </UiSelectTrigger>
                <UiSelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <UiSelectItem key={opt.value || "__all__"} value={opt.value || "__all__"}>
                      {opt.label}
                    </UiSelectItem>
                  ))}
                </UiSelectContent>
              </UiSelect>
            </div>
            {accounts.length > 1 ? (
              <div className="w-[180px]">
                <UiSelect
                  value={accountId || "__all__"}
                  onValueChange={(value) => setAccountId(value === "__all__" ? "" : value)}
                >
                  <UiSelectTrigger aria-label="Filter by number" className="h-11 w-full rounded-full text-[15px]">
                    <UiSelectValue />
                  </UiSelectTrigger>
                  <UiSelectContent>
                    <UiSelectItem value="__all__">All numbers</UiSelectItem>
                    {accounts.map((a) => (
                      <UiSelectItem key={a.id} value={a.id}>
                        {a.label}
                      </UiSelectItem>
                    ))}
                  </UiSelectContent>
                </UiSelect>
              </div>
            ) : null}
          </div>
        </div>
        {filtered ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-ink-mute">
            <span className="inline-flex items-center gap-1.5">
              {loading ? <RefreshCw className="size-3.5 animate-spin" aria-hidden /> : null}
              {loading ? "Updating…" : (
                <>
                  {total.toLocaleString()} message{total === 1 ? "" : "s"}
                  {hasFilters ? " match your filters" : ""}
                </>
              )}
            </span>
            {hasFilters ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setAccountId("");
                  setDirection("");
                }}
                className="h-auto px-0 text-[14px] font-semibold text-ink-soft hover:text-white hover:underline"
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>

      {error ? (
        <LoadError message={error} onRetry={() => void load("filter")} />
      ) : rows.length === 0 ? (
        <Card>
          {hasFilters ? (
            <EmptyState
              icon={<Search className="size-5" />}
              title="No messages match those filters"
              description="Try a different search term or clear the filters to see everything."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setStatus("");
                    setAccountId("");
                    setDirection("");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<History className="size-5" />}
              title="No messages yet"
              description="Once you schedule your first message — or someone replies to your number — it will show up here with its delivery status."
              action={
                <Link
                  to="/app/schedule"
                  className="inline-flex h-9 items-center justify-center rounded-full bg-white px-4 text-[15px] font-semibold text-[#0e0e0e] transition hover:bg-pink hover:text-white"
                >
                  New post
                </Link>
              }
            />
          )}
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="hidden items-center gap-4 border-b border-line-soft bg-paper/60 px-5 py-2.5 text-[14px] font-medium text-ink-mute lg:flex">
              <span className="w-9 shrink-0" />
              <span className="w-[150px] shrink-0">Recipient</span>
              <span className="min-w-0 flex-1">Message</span>
              <span className="w-[110px] shrink-0">Status</span>
              <span className="w-[150px] shrink-0 text-right">When</span>
            </div>
            <ul className="divide-y divide-line-soft">
              {rows.map((m) => {
                const inbound = m.direction === "inbound";
                return (
                  <li key={m.id}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setDetail(m)}
                      className="flex h-auto w-full items-start justify-start gap-3 whitespace-normal rounded-none px-4 py-3.5 text-left font-normal hover:bg-paper/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/70 sm:gap-4 sm:px-5"
                    >
                      <span className="mt-1 shrink-0 text-ink-mute">
                        {inbound ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                      </span>
                      <div className="hidden w-[150px] shrink-0 lg:block">
                        <div className="truncate text-[15.5px] font-semibold text-ink">
                          {inbound ? displayPhone(m.fromPhone || m.toPhone) : displayPhone(m.toPhone)}
                        </div>
                        <div className="mt-0.5 text-[13.5px] text-ink-mute">
                          {inbound ? "Replied" : `From ${m.accountLabel || "WhatsApp"}`}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 lg:hidden">
                          <span className="truncate text-[15px] font-semibold text-ink">
                            {inbound ? displayPhone(m.fromPhone || m.toPhone) : displayPhone(m.toPhone)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-start gap-2 lg:mt-0">
                          {m.kind && m.kind !== "text" ? (
                            <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md bg-paper-deep px-1.5 py-0.5 text-[12.5px] font-semibold uppercase tracking-wide text-ink-soft">
                              <MediaKindIcon kind={m.kind} className="size-3" />
                              {m.kind}
                            </span>
                          ) : null}
                          <p className="line-clamp-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink-soft">
                            {m.body || (m.kind && m.kind !== "text" ? `[${m.kind} attachment]` : "—")}
                          </p>
                        </div>
                        {m.error ? (
                          <p className="mt-1 text-[14px] font-medium text-danger">{m.error}</p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 lg:hidden">
                          <RowStatus m={m} />
                          <span className="text-[13px] text-ink-mute tabular">·</span>
                          <span className="text-[13.5px] font-medium text-ink-soft tabular">{formatTimeAgo(m.createdAt)}</span>
                          <span className="text-[13px] text-ink-mute tabular">{formatTimeOnly(m.createdAt, tz)}</span>
                          {!inbound ? (
                            <>
                              <span className="text-[13px] text-ink-mute tabular">·</span>
                              <span className="truncate text-[13px] text-ink-mute">{m.accountLabel || "WhatsApp"}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <div className="hidden w-[110px] shrink-0 lg:block">
                        <RowStatus m={m} />
                      </div>
                      <div className="hidden w-[150px] shrink-0 text-right lg:block">
                        <div className="text-[14.5px] font-medium text-ink-soft tabular">{formatTimeAgo(m.createdAt)}</div>
                        <div className="mt-0.5 text-[13.5px] text-ink-mute tabular">
                          {formatTimeOnly(m.createdAt, tz)}
                        </div>
                      </div>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <span className="text-[14.5px] text-ink-mute">
              Showing {rows.length.toLocaleString()} of {total.toLocaleString()}
            </span>
            {rows.length < total ? (
              <Button variant="secondary" onClick={() => void load("more")} loading={loadingMore}>
                {!loadingMore ? <RefreshCw className="size-3.5" /> : null}
                Load more
              </Button>
            ) : null}
          </div>
        </>
      )}

      <MessageDetailModal message={detail} tz={tz} onClose={() => setDetail(null)} />
    </div>
  );
}

function RowStatus({ m }: { m: MessageRow }) {
  if (m.direction === "inbound") {
    return (
      <Status tone="blue" icon={Inbox}>
        Reply
      </Status>
    );
  }
  return <StatusBadge status={m.status} kind="message" className="whitespace-nowrap" />;
}

function MessageDetailModal({
  message,
  tz,
  onClose,
}: {
  message: MessageRow | null;
  tz: string;
  onClose: () => void;
}) {
  if (!message) return null;
  const inbound = message.direction === "inbound";
  const phone = inbound ? message.fromPhone || message.toPhone : message.toPhone;
  return (
    <Modal
      open={!!message}
      onClose={onClose}
      size="md"
      title={inbound ? "Received message" : "Sent message"}
      description={`${inbound ? "From" : "To"} ${displayPhone(phone)}`}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="rounded-xl border border-white/[0.05] bg-paper/60 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <Badge tone={inbound ? "blue" : "slate"}>{inbound ? "Inbound" : "Outbound"}</Badge>
            <StatusBadge status={message.status} kind="message" />
          </div>
          {message.kind && message.kind !== "text" ? (
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[13.5px] font-semibold uppercase tracking-wide text-ink-soft">
              <MediaKindIcon kind={message.kind} className="size-3.5" />
              {message.kind} attachment
            </div>
          ) : null}
          {message.body ? (
            <p className="whitespace-pre-wrap break-words text-[16px] leading-relaxed text-ink">{message.body}</p>
          ) : (
            <p className="text-[15px] italic text-ink-mute">No text content.</p>
          )}
          {message.error ? (
            <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-[14.5px] font-medium text-danger">{message.error}</p>
          ) : null}
        </div>

        <dl>
          <DetailRow label="Direction">{inbound ? "Inbound — from your customer" : "Outbound — sent by you"}</DetailRow>
          {inbound ? (
            <DetailRow label="From">{displayPhone(message.fromPhone || message.toPhone)}</DetailRow>
          ) : (
            <DetailRow label="To">{displayPhone(message.toPhone)}</DetailRow>
          )}
          <DetailRow label="WhatsApp number">{message.accountLabel || "WhatsApp"}</DetailRow>
          <DetailRow label="Created">{formatFullDateTime(message.createdAt, tz)}</DetailRow>
          {message.sentAt ? <DetailRow label="Sent">{formatFullDateTime(message.sentAt, tz)}</DetailRow> : null}
          {message.deliveredAt ? <DetailRow label="Delivered">{formatFullDateTime(message.deliveredAt, tz)}</DetailRow> : null}
          {message.readAt ? <DetailRow label="Read">{formatFullDateTime(message.readAt, tz)}</DetailRow> : null}
          {message.receivedAt ? <DetailRow label="Received">{formatFullDateTime(message.receivedAt, tz)}</DetailRow> : null}
          {message.waMessageId ? (
            <DetailRow label="WhatsApp message ID" mono>
              {message.waMessageId}
            </DetailRow>
          ) : null}
          {message.scheduledMessageId ? (
            <DetailRow label="Scheduled message" mono>
              {message.scheduledMessageId}
            </DetailRow>
          ) : null}
        </dl>

        {message.scheduledMessageId ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-paper/50 px-4 py-3 text-[14.5px] text-ink-soft">
            <span>Want to send something similar later?</span>
            <Link
              to={`/app/queue?tab=all&highlight=${message.scheduledMessageId}`}
              onClick={onClose}
              className="font-semibold text-brand-bright hover:underline"
            >
              View message
            </Link>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
