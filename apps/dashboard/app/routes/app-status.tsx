import * as React from "react";
import { ScheduledActions } from "~/components/scheduled-actions";
import { ContactAvatar } from "~/components/contact-avatar";
import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock3,
  History,
  Image as ImageIcon,
  Phone,
  Play,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Type,
  Upload,
  Users,
  X,
} from "lucide-react";
import { MEDIA_LIMITS, mediaKindFromMime } from "@fastpace/shared";
import { api, apiBlob, buildQuery, errorMessage, isAbort } from "~/lib/api";
import { useInterval } from "~/lib/hooks";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import {
  displayPhone,
  formatFullDateTime,
  formatScheduleTime,
  formatTimeAgo,
  formatTimeOnly,
} from "~/lib/format";
import { cn, formatBytes } from "~/lib/utils";
import type { Account, StatusesResponse, StatusItem, StatusMeta } from "~/lib/types";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  StatusBadge,
  Textarea,
  buttonClasses,
} from "~/components/ui";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "~/components/shadcn/select";
import { DetailRow, LoadError, MediaKindIcon } from "~/components/app-bits";
import { DEFAULT_REPEAT, RepeatPicker, computeRepeatDates, type RepeatSettings } from "~/components/repeat-picker";
import { useToast } from "~/components/Toast";

export function meta() {
  return [{ title: "WhatsApp Status — PaceSend" }];
}

const BG_COLORS = [
  { hex: "#1f2937", label: "Slate" },
  { hex: "#315575", label: "Steel" },
  { hex: "#2f4f4f", label: "Pine" },
  { hex: "#4a3b5c", label: "Plum" },
  { hex: "#6b3e3e", label: "Clay" },
  { hex: "#0e0e0e", label: "Ink" },
];

const FONTS = [
  { id: 0, label: "Sans", className: "font-sans" },
  { id: 1, label: "Serif", className: "font-serif" },
  { id: 2, label: "Mono", className: "font-mono" },
  { id: 3, label: "Bold", className: "font-display font-bold" },
];

type WaContact = { id: string; name?: string | null; notify?: string | null; verifiedName?: string | null };
type Audience = "all" | "selected" | "custom";

const AUDIENCE_OPTIONS: Array<{
  id: Audience;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "all", title: "All contacts", desc: "Everyone synced to this number", icon: Users },
  { id: "selected", title: "Selected contacts", desc: "Pick from WhatsApp contacts", icon: CheckCircle2 },
  { id: "custom", title: "Phone numbers", desc: "Test unsaved recipients", icon: Phone },
];

type HistoryFilter = "" | "published" | "scheduled" | "attention";

const HISTORY_TABS: Array<{
  id: HistoryFilter;
  label: string;
  countKey: keyof StatusesResponse["counts"];
}> = [
  { id: "published", label: "Published", countKey: "published" },
  { id: "scheduled", label: "Scheduled", countKey: "scheduled" },
  { id: "attention", label: "Needs attention", countKey: "attention" },
  { id: "", label: "All statuses", countKey: "all" },
];

const HISTORY_PAGE_SIZE = 12;

export async function loader({ request }: LoaderFunctionArgs) {
  const [accountsResult, statusesResult] = await Promise.all([
    serverApi<{ accounts: Account[] }>(request, "/accounts").then(
      (res) => ({ accounts: res.accounts, error: null as string | null }),
      (err: unknown) => {
        if (err instanceof ServerApiError) return { accounts: [] as Account[], error: err.message };
        throw err;
      },
    ),
    serverApi<StatusesResponse>(
      request,
      `/statuses${buildQuery({ limit: HISTORY_PAGE_SIZE, offset: 0 })}`,
    ).then(
      (statuses) => ({ statuses, error: null as string | null }),
      (err: unknown) => {
        if (err instanceof ServerApiError) return { statuses: null, error: err.message };
        throw err;
      },
    ),
  ]);
  return {
    accounts: accountsResult.accounts,
    statuses: statusesResult.statuses,
    error: accountsResult.error,
    historyError: statusesResult.error,
  };
}

function parseCustomNumbers(raw: string): string[] {
  const numbers = raw
    .split(/[\n,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  const invalid = numbers.filter((n) => {
    const digits = n.replace(/\D/g, "");
    return digits.length < 6 || digits.length > 15 || /[a-zA-Z]/.test(n);
  });
  if (invalid.length > 0) {
    throw new Error(
      `Invalid phone number${invalid.length > 1 ? "s" : ""}: ${invalid.join(", ")}. Use digits only, e.g. +233 20 123 4567.`,
    );
  }
  return numbers;
}

function toLocalDateTimeInput(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusFontClass(font: number | null | undefined): string {
  return (FONTS.find((f) => f.id === font) ?? FONTS[0]).className;
}

function displayRecipient(value: string): string {
  const clean = value.trim();
  if (/^\d{6,15}$/.test(clean)) return displayPhone(`+${clean}`);
  return displayPhone(clean);
}

function audienceLabel(meta: StatusMeta | null | undefined): string {
  const recipients = meta?.recipients;
  if (!recipients || recipients.length === 0) return "All contacts";
  return `${recipients.length} recipient${recipients.length === 1 ? "" : "s"}`;
}

function audienceDetail(meta: StatusMeta | null | undefined): string {
  const recipients = meta?.recipients;
  if (!recipients || recipients.length === 0) return "Everyone synced to this WhatsApp number";
  const shown = recipients.slice(0, 6).map(displayRecipient).join(", ");
  return recipients.length > 6 ? `${shown} +${recipients.length - 6} more` : shown;
}

function statusDisplayTime(item: StatusItem): string {
  return item.sentAt || item.scheduledFor || item.createdAt;
}

function isMediaStatus(item: StatusItem, kind?: string | null): boolean {
  const value = kind || item.mediaKind || "";
  return value === "image" || value === "video";
}

function useStatusMedia(statusId: string, enabled: boolean) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!enabled) {
      setUrl(null);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);
    apiBlob(`/statuses/${encodeURIComponent(statusId)}/media`, { signal: controller.signal })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (!isAbort(err) && active) setFailed(true);
      });
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [statusId, enabled]);

  return { url, failed };
}

function StatusMediaFrame({
  item,
  fit = "cover",
  className,
}: {
  item: StatusItem;
  fit?: "cover" | "contain";
  className?: string;
}) {
  const enabled = item.hasMedia && isMediaStatus(item);
  const { url, failed } = useStatusMedia(item.id, enabled);
  const fitClass = fit === "contain" ? "object-contain" : "object-cover";

  if (!enabled || failed) {
    return (
      <div className={cn("flex h-full w-full items-center justify-center bg-black/30 text-white/45", className)}>
        <MediaKindIcon kind={item.mediaKind} className="size-7" />
      </div>
    );
  }

  if (!url) {
    return (
      <div className={cn("flex h-full w-full items-center justify-center bg-white/[0.04]", className)}>
        <span className="size-6 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
      </div>
    );
  }

  if (item.mediaKind === "video") {
    return (
      <video
        src={url}
        className={cn("h-full w-full", fitClass, className)}
        muted
        playsInline
        preload="metadata"
        controls={fit === "contain"}
      />
    );
  }

  return <img src={url} alt={item.body || "WhatsApp status media"} className={cn("h-full w-full", fitClass, className)} />;
}

export default function StatusPage() {
  const { me } = useWorkspace();
  const toast = useToast();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const initialData = useLoaderData<typeof loader>();
  const composerRef = React.useRef<HTMLDivElement>(null);
  const tz = me.workspace.timezone || "UTC";

  const [accounts, setAccounts] = React.useState<Account[]>(() => initialData.accounts);
  const [accountId, setAccountId] = React.useState(() => {
    const list = initialData.accounts;
    return list.find((a) => a.status === "connected")?.id ?? list[0]?.id ?? "";
  });
  const [loadError, setLoadError] = React.useState<string | null>(() => initialData.error);

  const [mode, setMode] = React.useState<"text" | "image">("text");
  const [scheduled, setScheduled] = React.useState(false);
  const [text, setText] = React.useState("");
  const [bgColor, setBgColor] = React.useState(BG_COLORS[1].hex);
  const [fontId, setFontId] = React.useState(0);

  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [caption, setCaption] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [scheduledFor, setScheduledFor] = React.useState<Date | null>(null);
  const [repeat, setRepeat] = React.useState<RepeatSettings>(DEFAULT_REPEAT);

  const [audience, setAudience] = React.useState<Audience>("all");
  const [waContacts, setWaContacts] = React.useState<WaContact[]>([]);
  const [contactsLoading, setContactsLoading] = React.useState(false);
  const [contactsError, setContactsError] = React.useState<string | null>(null);
  const [contactSearch, setContactSearch] = React.useState("");
  const [selectedContacts, setSelectedContacts] = React.useState<string[]>([]);
  const [customNumbers, setCustomNumbers] = React.useState("");

  const [historyFilter, setHistoryFilter] = React.useState<HistoryFilter>("");
  const [historyAccountId, setHistoryAccountId] = React.useState("");
  const [historyItems, setHistoryItems] = React.useState<StatusItem[]>(() => initialData.statuses?.items ?? []);
  const [historyCounts, setHistoryCounts] = React.useState<StatusesResponse["counts"] | null>(
    () => initialData.statuses?.counts ?? null,
  );
  const [historyTotal, setHistoryTotal] = React.useState(() => initialData.statuses?.total ?? 0);
  const [historyLoadingMore, setHistoryLoadingMore] = React.useState(false);
  const [historyRefreshing, setHistoryRefreshing] = React.useState(false);
  const [historyError, setHistoryError] = React.useState<string | null>(() => initialData.historyError);
  const [detail, setDetail] = React.useState<StatusItem | null>(null);
  const historyItemsRef = React.useRef<StatusItem[]>([]);
  const historyRequestRef = React.useRef(0);
  const loadedWorkspaceRef = React.useRef(me.activeWorkspaceId);

  React.useEffect(() => {
    historyItemsRef.current = historyItems;
  }, [historyItems]);

  React.useEffect(() => {
    if (loadedWorkspaceRef.current === me.activeWorkspaceId) return;
    loadedWorkspaceRef.current = me.activeWorkspaceId;
    let cancelled = false;
    setLoadError(null);
    api<{ accounts: Account[] }>("/accounts")
      .then((res) => {
        if (cancelled) return;
        setAccounts(res.accounts);
        setAccountId(res.accounts.find((a) => a.status === "connected")?.id ?? res.accounts[0]?.id ?? "");
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err, "Couldn't load your WhatsApp numbers."));
      });
    return () => {
      cancelled = true;
    };
  }, [me.activeWorkspaceId]);

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  React.useEffect(() => {
    setSelectedContacts([]);
    setContactSearch("");
  }, [accountId]);

  React.useEffect(() => {
    if (audience !== "selected" || !accountId) return;
    let cancelled = false;
    setContactsLoading(true);
    setContactsError(null);
    api<{ contacts: WaContact[] }>(`/accounts/${encodeURIComponent(accountId)}/wa-contacts`)
      .then((res) => {
        if (!cancelled) setWaContacts(res.contacts ?? []);
      })
      .catch((err) => {
        if (!cancelled) {
          setWaContacts([]);
          setContactsError(errorMessage(err, "Couldn't load WhatsApp contacts for this number."));
        }
      })
      .finally(() => {
        if (!cancelled) setContactsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [audience, accountId]);

  const loadHistory = React.useCallback(
    async (mode: "filter" | "manual" | "more" | "silent", signal?: AbortSignal) => {
      const reqId = ++historyRequestRef.current;
      if (mode === "manual") {
        setHistoryRefreshing(true);
      } else if (mode === "more") {
        setHistoryLoadingMore(true);
      }

      try {
        const offset = mode === "more" ? historyItemsRef.current.length : 0;
        const query = buildQuery({
          filter: historyFilter,
          accountId: historyAccountId,
          limit: HISTORY_PAGE_SIZE,
          offset,
        });
        const res = await api<StatusesResponse>(`/statuses${query}`, { signal });
        if (reqId !== historyRequestRef.current) return;
        setHistoryTotal(res.total);
        setHistoryCounts(res.counts);
        setHistoryError(null);
        if (mode === "more") {
          setHistoryItems((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            return [...prev, ...res.items.filter((item) => !seen.has(item.id))];
          });
        } else {
          setHistoryItems(res.items);
        }
      } catch (err) {
        if (isAbort(err)) return;
        if (reqId !== historyRequestRef.current) return;
        if (mode === "filter") {
          setHistoryError(errorMessage(err, "Couldn't load your status history."));
        } else if (mode === "manual" || mode === "more") {
          toast.error(errorMessage(err, "Couldn't refresh your status history."));
        }
      } finally {
        if (reqId === historyRequestRef.current) {
          if (mode === "manual") setHistoryRefreshing(false);
          if (mode === "more") setHistoryLoadingMore(false);
        }
      }
    },
    [historyFilter, historyAccountId, toast],
  );

  const historyQueryKey = `${me.activeWorkspaceId}|${buildQuery({ filter: historyFilter, accountId: historyAccountId })}`;
  const loadedHistoryQueryRef = React.useRef(historyQueryKey);
  React.useEffect(() => {
    if (loadedHistoryQueryRef.current === historyQueryKey) return;
    loadedHistoryQueryRef.current = historyQueryKey;
    const controller = new AbortController();
    void loadHistory("filter", controller.signal);
    return () => controller.abort();
  }, [historyQueryKey, loadHistory]);

  const hasUnfinishedStatuses = (historyCounts?.scheduled ?? 0) > 0;
  useInterval(
    () => {
      void loadHistory("silent");
    },
    hasUnfinishedStatuses ? 15_000 : null,
  );

  const filteredContacts = React.useMemo(() => {
    const visible = waContacts.filter(
      (c) => !c.id.endsWith("@lid") || Boolean(c.name || c.notify || c.verifiedName),
    );
    const q = contactSearch.trim().toLowerCase();
    if (!q) return visible;
    return visible.filter((contact) =>
      [contact.name, contact.notify, contact.verifiedName, contact.id].some((value) =>
        (value || "").toLowerCase().includes(q),
      ),
    );
  }, [contactSearch, waContacts]);

  const selectedAccount = accounts.find((account) => account.id === accountId) ?? null;

  function toggleContact(id: string) {
    setSelectedContacts((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function buildAudience(): { recipients?: string[]; error?: string } {
    if (audience === "all") return {};
    if (audience === "selected") {
      if (selectedContacts.length === 0) {
        return { error: "Pick at least one contact, or switch the audience back to all contacts." };
      }
      return { recipients: selectedContacts };
    }
    let custom: string[];
    try {
      custom = parseCustomNumbers(customNumbers);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Invalid phone number." };
    }
    if (custom.length === 0) {
      return { error: "Add at least one phone number, or switch the audience back to all contacts." };
    }
    return { recipients: custom };
  }

  function onPickFile(picked: File | null) {
    if (!picked) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    const kind = mediaKindFromMime(picked.type);
    if (kind !== "image" && kind !== "video") {
      toast.error("Choose an image or video file.");
      return;
    }
    const limit = MEDIA_LIMITS[kind];
    if (limit && picked.size > limit) {
      toast.error(`That file is too large. Max ${formatBytes(limit)} for ${kind}s.`);
      return;
    }
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId) return;
    if (mode === "text" && !text.trim()) {
      toast.error("Write a status message first.");
      return;
    }
    if (mode === "image" && !file) {
      toast.error("Pick an image or video to post.");
      return;
    }
    if (scheduled && !scheduledFor) {
      toast.error("Pick a date and time to schedule this status.");
      return;
    }
    const audienceResult = buildAudience();
    if (audienceResult.error) {
      toast.error(audienceResult.error);
      return;
    }
    const recipients = audienceResult.recipients;
    const isScheduled = scheduled && !!scheduledFor;
    const targetDates = isScheduled && scheduledFor
      ? computeRepeatDates(scheduledFor, repeat)
      : [];
    setSubmitting(true);
    try {
      if (mode === "text") {
        if (isScheduled && scheduledFor) {
          for (const dt of targetDates) {
            await api(`/accounts/${encodeURIComponent(accountId)}/status/schedule`, {
              method: "POST",
              body: {
                text: text.trim(),
                backgroundColor: bgColor,
                font: fontId,
                scheduledFor: dt.toISOString(),
                ...(recipients ? { recipients } : {}),
              },
            });
          }
          setText("");
          setScheduledFor(null);
          setScheduled(false);
          setRepeat(DEFAULT_REPEAT);
          toast.success(
            targetDates.length > 1
              ? `Scheduled ${targetDates.length} repeating statuses.`
              : "WhatsApp status scheduled.",
          );
        } else {
          await api(`/accounts/${encodeURIComponent(accountId)}/status`, {
            method: "POST",
            body: {
              text: text.trim(),
              backgroundColor: bgColor,
              font: fontId,
              ...(recipients ? { recipients } : {}),
            },
          });
          setText("");
          toast.success("WhatsApp status posted.");
        }
      } else if (file) {
        if (isScheduled && scheduledFor) {
          for (const dt of targetDates) {
            const form = new FormData();
            form.set("file", file);
            if (caption.trim()) form.set("caption", caption.trim());
            form.set("scheduledFor", dt.toISOString());
            if (recipients) form.set("recipients", JSON.stringify(recipients));
            await api(`/accounts/${encodeURIComponent(accountId)}/status/schedule`, {
              method: "POST",
              body: form,
            });
          }
          onPickFile(null);
          setCaption("");
          setScheduledFor(null);
          setScheduled(false);
          setRepeat(DEFAULT_REPEAT);
          toast.success(
            targetDates.length > 1
              ? `Scheduled ${targetDates.length} repeating statuses.`
              : "WhatsApp status scheduled.",
          );
        } else {
          const form = new FormData();
          form.set("file", file);
          if (caption.trim()) form.set("caption", caption.trim());
          if (recipients) form.set("recipients", JSON.stringify(recipients));
          await api(`/accounts/${encodeURIComponent(accountId)}/status`, {
            method: "POST",
            body: form,
          });
          onPickFile(null);
          setCaption("");
          toast.success("WhatsApp status posted.");
        }
      }

      if (!isScheduled && historyFilter !== "published") {
        setHistoryFilter("published");
      } else {
        void loadHistory("silent");
      }
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't post your WhatsApp status."));
      void loadHistory("silent");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) return <LoadError message={loadError} />;

  if (accounts.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="WhatsApp Status" description="Post text or media updates to your WhatsApp Status." />
        <Card>
          <EmptyState
            icon={<Smartphone className="size-5" />}
            title="Connect a WhatsApp number first"
            description="Link your WhatsApp number to post status updates directly from PaceSend."
            action={
              <Link to="/app/accounts" className={buttonClasses({ variant: "primary" })}>
                Connect number
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const activeFont = FONTS.find((f) => f.id === fontId) ?? FONTS[0];
  const selectedAccountName = selectedAccount?.label || "My Status";
  const audienceCount = parseCustomNumbers(customNumbers).length;
  const previewWhen = scheduled && scheduledFor ? formatScheduleTime(scheduledFor, tz) : "Just now";
  const statusLimit = me.plan.limits.maxStatusPostsPerMonth;
  const statusUsed = me.usage.statusPostsThisMonth;
  const statusAtLimit = statusLimit != null && statusUsed >= statusLimit;

  return (
    <div className="space-y-10">
      <PageHeader
        title="WhatsApp Status"
        description="Share a text, photo, or video update to your WhatsApp Status. Statuses disappear after 24 hours."
      />

      {statusAtLimit ? (
        <Alert
          tone="warn"
          title={statusLimit === 0 ? "Status posts aren't included in your plan" : "You've reached this month's Status post limit"}
          action={
            <Link to="/app/billing" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              View plans
            </Link>
          }
        >
          {statusLimit === 0
            ? `Your ${me.plan.name} plan doesn't include Status posts. Upgrade to post Status updates.`
            : `Your ${me.plan.name} plan includes ${statusLimit?.toLocaleString()} Status posts a month, and you've used ${statusUsed.toLocaleString()}. Upgrade or wait until next month.`}
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_336px]">
        <div ref={composerRef}>
          <form onSubmit={onSubmit}>
            <Card className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-line-soft bg-paper/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div>
                  <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-white">Create a status</h2>
                  <p className="mt-0.5 text-[14px] text-ink-mute">Choose where it goes, who sees it, and what it says.</p>
                </div>
                <div className="flex w-full items-center gap-1 rounded-full bg-white/[0.06] p-1 sm:inline-flex sm:w-fit" role="group" aria-label="When to post">
                  <Button
                    type="button"
                    variant={!scheduled ? "lime" : "ghost"}
                    size="sm"
                    onClick={() => {
                      setScheduled(false);
                      setScheduledFor(null);
                    }}
                    aria-pressed={!scheduled}
                    className="h-8 flex-1 rounded-full px-3.5 text-[12.5px] font-medium sm:flex-initial"
                  >
                    <Send className="size-3.5" /> Post now
                  </Button>
                  <Button
                    type="button"
                    variant={scheduled ? "lime" : "ghost"}
                    size="sm"
                    onClick={() => setScheduled(true)}
                    aria-pressed={scheduled}
                    className="h-8 flex-1 rounded-full px-3.5 text-[12.5px] font-medium sm:flex-initial"
                  >
                    <CalendarClock className="size-3.5" /> Schedule
                  </Button>
                </div>
              </div>

              <div className="space-y-6 p-5 sm:p-6">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Post from" htmlFor="status-account">
                    <UiSelect value={accountId} onValueChange={setAccountId}>
                      <UiSelectTrigger id="status-account" className="h-10 w-full rounded-full px-4 text-[14.5px]">
                        <UiSelectValue placeholder="Choose a number" />
                      </UiSelectTrigger>
                      <UiSelectContent>
                        {accounts.map((a) => (
                          <UiSelectItem key={a.id} value={a.id}>
                            {a.label} · {a.status === "connected" ? "Connected" : a.status.replace(/_/g, " ")}
                          </UiSelectItem>
                        ))}
                      </UiSelectContent>
                    </UiSelect>
                  </Field>

                  <Field label="When to post">
                    {scheduled ? (
                      <div className="flex items-center gap-2">
                        <Input
                          type="datetime-local"
                          aria-label="Scheduled date and time"
                          value={toLocalDateTimeInput(scheduledFor)}
                          min={toLocalDateTimeInput(new Date())}
                          onChange={(e) => setScheduledFor(e.target.value ? new Date(e.target.value) : null)}
                          className="h-10 min-w-0 flex-1 [color-scheme:dark]"
                        />
                        {scheduledFor ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setScheduledFor(null)}
                            className="h-10 shrink-0 rounded-full px-3 text-[12.5px] font-medium text-ink-mute hover:bg-white/[0.06] hover:text-white"
                            aria-label="Clear schedule"
                          >
                            Clear
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex h-10 items-center gap-2 rounded-full border border-line-soft bg-white/[0.03] px-4 text-[13px] text-ink-mute">
                        <Send className="size-3.5 shrink-0 text-ink-soft" />
                        Goes out immediately to your audience
                      </div>
                    )}
                  </Field>
                </div>

                {scheduled ? (
                  <RepeatPicker settings={repeat} onChange={setRepeat} startDate={scheduledFor} timeZone={tz} />
                ) : null}

                <Field
                  label="Audience"
                  hint="Your WhatsApp privacy settings still decide who can actually see the status."
                >
                  <div className="space-y-3">
                    <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Status audience">
                      {AUDIENCE_OPTIONS.map((option) => {
                        const Icon = option.icon;
                        const active = audience === option.id;
                        return (
                          <Button
                            key={option.id}
                            type="button"
                            variant="ghost"
                            onClick={() => setAudience(option.id)}
                            aria-pressed={active}
                            className={cn(
                              "flex h-auto items-center justify-start gap-3 whitespace-normal rounded-xl border border-transparent px-3.5 py-2.5 text-left font-normal transition",
                              active
                                ? "bg-white/[0.1] hover:bg-white/[0.1]"
                                : "bg-surface hover:bg-white/[0.05]",
                            )}
                          >
                            <span
                              className={cn(
                                "flex size-8 shrink-0 items-center justify-center rounded-full transition",
                                active ? "bg-white text-[#0e0e0e]" : "bg-white/[0.06] text-ink-soft",
                              )}
                            >
                              <Icon className="size-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-[13px] font-semibold text-white">{option.title}</span>
                              <span className="block truncate text-[11.5px] text-ink-mute">{option.desc}</span>
                            </span>
                          </Button>
                        );
                      })}
                    </div>

                    {audience === "selected" ? (
                      <div className="space-y-2.5 rounded-2xl border border-line bg-paper-deep/60 p-3">
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <Search
                              className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-mute"
                              aria-hidden
                            />
                            <Input
                              value={contactSearch}
                              onChange={(e) => setContactSearch(e.target.value)}
                              placeholder="Search WhatsApp contacts"
                              className="h-9 rounded-lg pl-9 text-[13px]"
                              aria-label="Search WhatsApp contacts"
                            />
                          </div>
                          {selectedContacts.length > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedContacts([])}
                              className="h-9 shrink-0 rounded-full px-3 text-[12px] font-medium text-ink-mute hover:bg-white/[0.06] hover:text-white"
                            >
                              Clear ({selectedContacts.length})
                            </Button>
                          ) : null}
                        </div>
                        {contactsLoading ? (
                          <div className="flex items-center justify-center gap-2 py-5 text-xs text-ink-mute">
                            <span className="size-3.5 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
                            Loading contacts…
                          </div>
                        ) : contactsError ? (
                          <div className="py-4 text-center text-xs text-danger">{contactsError}</div>
                        ) : filteredContacts.length === 0 ? (
                          <div className="py-4 text-center text-xs text-ink-mute">
                            {waContacts.length === 0
                              ? "No WhatsApp contacts synced for this number yet."
                              : "No contacts match your search."}
                          </div>
                        ) : (
                          <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
                            {filteredContacts.map((contact) => {
                              const checked = selectedContacts.includes(contact.id);
                              const isLid = contact.id.endsWith("@lid");
                              const label = contact.name || contact.notify || contact.verifiedName || (isLid ? "WhatsApp contact" : displayPhone(`+${contact.id.replace(/@.*/, "")}`));
                              const subtitle = isLid ? "Private WhatsApp ID" : displayPhone(`+${contact.id.replace(/@.*/, "")}`);
                              return (
                                <Button
                                  key={contact.id}
                                  type="button"
                                  variant="ghost"
                                  onClick={() => toggleContact(contact.id)}
                                  aria-pressed={checked}
                                  className={cn(
                                    "flex h-auto w-full items-center justify-between gap-2 whitespace-normal rounded-lg px-3 py-2 text-left font-normal transition",
                                    checked
                                      ? "bg-white/[0.09] text-white"
                                      : "text-ink-soft hover:bg-white/[0.04] hover:text-white",
                                  )}
                                >
                                  <ContactAvatar accountId={selectedAccount?.status === "connected" ? accountId : undefined}
                                    recipient={contact.id} name={label} className="size-8" />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13px] font-medium">{label}</span>
                                    <span className="block truncate font-mono text-[11.5px] text-ink-mute">
                                      {subtitle}
                                    </span>
                                  </span>
                                  <span
                                    className={cn(
                                      "flex size-[18px] shrink-0 items-center justify-center rounded-md border transition",
                                      checked ? "border-white bg-white text-black" : "border-white/20",
                                    )}
                                  >
                                    {checked ? <Check className="size-3" /> : null}
                                  </span>
                                </Button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}

                    {audience === "custom" ? (
                      <div className="space-y-2.5 rounded-2xl border border-line bg-paper-deep/60 p-3">
                        <Textarea
                          value={customNumbers}
                          onChange={(e) => setCustomNumbers(e.target.value)}
                          rows={3}
                          placeholder="e.g. 2348012345678, 2348098765432"
                          className="min-h-[84px]"
                          aria-label="Phone numbers"
                        />
                        <p className="flex items-start gap-1.5 text-[11.5px] text-ink-mute">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-400/80" aria-hidden />
                          Numbers you haven&apos;t saved may not actually see the status — WhatsApp&apos;s privacy rules
                          still apply. Use this for testing only.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </Field>
              </div>

              <div className="space-y-5 border-t border-line-soft px-5 py-6 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex w-full gap-1 rounded-full bg-white/[0.06] p-1 sm:inline-flex sm:w-fit" role="tablist" aria-label="Status type">
                    <Button
                      type="button"
                      role="tab"
                      aria-selected={mode === "text"}
                      variant={mode === "text" ? "lime" : "ghost"}
                      size="sm"
                      onClick={() => setMode("text")}
                      className="h-8 flex-1 rounded-full px-4 text-[13px] font-medium sm:flex-initial"
                    >
                      <Type className="size-3.5" /> Text
                    </Button>
                    <Button
                      type="button"
                      role="tab"
                      aria-selected={mode === "image"}
                      variant={mode === "image" ? "lime" : "ghost"}
                      size="sm"
                      onClick={() => setMode("image")}
                      className="h-8 flex-1 rounded-full px-4 text-[13px] font-medium sm:flex-initial"
                    >
                      <ImageIcon className="size-3.5" /> Photo / Video
                    </Button>
                  </div>
                </div>

                {mode === "text" ? (
                  <div className="space-y-4">
                    <Field
                      label="Status text"
                      htmlFor="status-text"
                      action={
                        <span className={cn("tabular text-[11.5px]", text.length >= 680 ? "text-warn" : "text-ink-mute")}>
                          {text.length}/700
                        </span>
                      }
                    >
                      <Textarea
                        id="status-text"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        maxLength={700}
                        placeholder="Share an update, offer, or announcement…"
                      />
                    </Field>

                    <div className="flex flex-wrap items-start justify-between gap-5">
                      <div className="space-y-2">
                        <div className="text-[12.5px] font-medium text-ink-mute">Background</div>
                        <div className="flex flex-wrap items-center gap-2">
                          {BG_COLORS.map((c) => (
                            <Button
                              key={c.hex}
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setBgColor(c.hex)}
                              title={c.label}
                              aria-label={`Background ${c.label}`}
                              aria-pressed={bgColor === c.hex}
                              className={cn(
                                "size-7 rounded-full border border-transparent p-0 transition hover:bg-transparent",
                                bgColor === c.hex
                                  ? "scale-110 ring-2 ring-white/40 ring-offset-2 ring-offset-surface"
                                  : "hover:scale-105",
                              )}
                              style={{ backgroundColor: c.hex }}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[12.5px] font-medium text-ink-mute">Font</div>
                        <div className="flex items-center gap-0.5 rounded-full bg-white/[0.06] p-1">
                          {FONTS.map((f) => (
                            <Button
                              key={f.id}
                              type="button"
                              variant={fontId === f.id ? "lime" : "ghost"}
                              size="sm"
                              onClick={() => setFontId(f.id)}
                              aria-pressed={fontId === f.id}
                              className="h-7 rounded-full px-3 py-1 text-[12px] font-medium"
                            >
                              {f.label}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={(e) => {
                        onPickFile(e.target.files?.[0] ?? null);
                        e.currentTarget.value = "";
                      }}
                    />
                    {file ? (
                      <div className="flex items-center gap-3 rounded-2xl border border-line bg-paper-deep/60 p-3">
                        <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black/40">
                          {previewUrl && file.type.startsWith("video/") ? (
                            <video src={previewUrl} className="h-full w-full object-cover" muted playsInline />
                          ) : previewUrl ? (
                            <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-medium text-white">{file.name}</div>
                          <div className="mt-0.5 text-[12px] text-ink-mute">
                            {file.type.startsWith("video/") ? "Video" : "Image"} · {formatBytes(file.size)}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-9 shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold"
                        >
                          Replace
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => onPickFile(null)}
                          aria-label="Remove file"
                          className="size-9 shrink-0 rounded-full p-0 text-ink-mute hover:bg-white/[0.08] hover:text-white"
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex h-auto w-full flex-col items-center justify-center gap-2.5 whitespace-normal rounded-2xl border border-dashed border-line bg-paper-deep/50 px-6 py-10 text-center font-normal transition hover:border-white/25 hover:bg-white/[0.02]"
                      >
                        <span className="flex size-10 items-center justify-center rounded-full border border-line-soft bg-surface text-ink-soft">
                          <Upload className="size-4" />
                        </span>
                        <span className="text-[14px] font-semibold text-white">Upload a photo or video</span>
                        <span className="text-[12.5px] text-ink-mute">JPG, PNG, WEBP, MP4 or MOV</span>
                      </Button>
                    )}

                    <Field
                      label="Caption"
                      htmlFor="status-caption"
                      optional
                      action={
                        <span className="tabular text-[11.5px] text-ink-mute">{caption.length}/700</span>
                      }
                    >
                      <Textarea
                        id="status-caption"
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        maxLength={700}
                        placeholder="Add an optional caption…"
                      />
                    </Field>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 border-t border-line-soft bg-paper/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="space-y-0.5 text-[12px] text-ink-mute">
                  <div className="flex items-center gap-1.5">
                    <Users className="size-3.5 shrink-0" />
                    {audience === "all"
                      ? "Audience: all synced contacts"
                      : audience === "selected"
                        ? `Audience: ${selectedContacts.length} selected contact${selectedContacts.length === 1 ? "" : "s"}`
                        : `Audience: ${audienceCount} phone number${audienceCount === 1 ? "" : "s"}`}
                  </div>
                  {scheduled && scheduledFor ? (
                    <div className="flex items-center gap-1.5">
                      <CalendarClock className="size-3.5 shrink-0" />
                      Scheduled for {formatScheduleTime(scheduledFor, tz)}
                    </div>
                  ) : null}
                </div>
                <Button
                  type="submit"
                  size="lg"
                  loading={submitting}
                  disabled={scheduled && !scheduledFor}
                  className="w-full sm:w-auto"
                >
                  {scheduled && scheduledFor ? (
                    <>
                      <CalendarClock className="size-4" /> Schedule status
                    </>
                  ) : (
                    <>
                      <Send className="size-4" /> Post status
                    </>
                  )}
                </Button>
              </div>
            </Card>
          </form>
        </div>

        {/* Live Status Preview */}
        <div className="space-y-3 xl:sticky xl:top-20">
          <div className="flex items-center justify-between px-1">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-mute">Live preview</div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-ink-mute">
              <Clock3 className="size-3" /> 24 hours
            </span>
          </div>

          <div className="relative mx-auto w-full max-w-[320px] rounded-[2.5rem] border border-white/10 bg-[#0b0b0b] p-2 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]">
            <div
              className="relative flex aspect-[9/16] w-full flex-col items-center justify-center overflow-hidden rounded-[2rem] p-5 text-center"
              style={{ backgroundColor: mode === "text" ? bgColor : "#0a0a0a" }}
            >
              {mode === "text" ? (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.04), rgba(0,0,0,0.34))" }}
                />
              ) : null}
              <div className="absolute left-3 right-3 top-3 flex gap-1">
                <span className="h-0.5 flex-1 rounded-full bg-white/90" />
                <span className="h-0.5 flex-1 rounded-full bg-white/30" />
                <span className="h-0.5 flex-1 rounded-full bg-white/30" />
              </div>
              <div className="absolute left-3.5 top-6 flex max-w-[calc(100%-28px)] items-center gap-2 text-left">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/20 text-[11px] font-bold text-white backdrop-blur-sm">
                  {(selectedAccountName || "W").slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold leading-tight text-white">My Status</div>
                  <div className="truncate text-[10.5px] leading-tight text-white/70">{previewWhen}</div>
                </div>
              </div>

              {mode === "text" ? (
                <p
                  className={cn(
                    "relative z-[1] max-w-full whitespace-pre-wrap break-words text-[21px] leading-snug text-white drop-shadow-sm",
                    activeFont.className,
                  )}
                >
                  {text.trim() || "Your status preview…"}
                </p>
              ) : previewUrl ? (
                file?.type.startsWith("video/") ? (
                  <video
                    src={previewUrl}
                    className="relative z-[1] max-h-full max-w-full rounded-2xl object-contain"
                    muted
                    playsInline
                    controls
                  />
                ) : (
                  <img src={previewUrl} alt="Status preview" className="relative z-[1] max-h-full max-w-full rounded-2xl object-contain" />
                )
              ) : (
                <div className="flex flex-col items-center gap-2 text-white/40">
                  <ImageIcon className="size-7" />
                  <span className="text-[13px]">No media selected</span>
                </div>
              )}

              {mode === "image" && caption.trim() ? (
                <div className="absolute bottom-4 left-3 right-3 rounded-2xl bg-black/65 px-3 py-2 text-left text-[12.5px] leading-snug text-white backdrop-blur-sm">
                  {caption.trim()}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mx-auto w-full max-w-[320px] rounded-2xl border border-line-soft bg-surface/70 p-3.5 text-[12px] leading-relaxed text-ink-mute">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-lime" />
              <span>Published statuses stay visible for 24 hours, then disappear automatically.</span>
            </div>
            <div className="mt-2 flex items-start gap-2">
              <Users className="mt-0.5 size-3.5 shrink-0 text-ink-soft" />
              <span>Audience selection narrows recipients, but WhatsApp privacy settings still apply.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Published status history */}
      <section className="space-y-4" aria-labelledby="status-history-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="status-history-heading" className="font-display text-[22px] font-bold tracking-[-0.025em] text-white">
              Status history
            </h2>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
              Every status you&apos;ve published, plus scheduled and failed sends.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {accounts.length > 1 ? (
              <UiSelect
                value={historyAccountId || "__all__"}
                onValueChange={(value) => setHistoryAccountId(value === "__all__" ? "" : value)}
              >
                <UiSelectTrigger
                  aria-label="Filter status history by number"
                  className="h-9 w-auto min-w-[150px] rounded-full text-[13px]"
                >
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
            ) : null}
            <Button variant="secondary" size="sm" onClick={() => void loadHistory("manual")} loading={historyRefreshing}>
              {!historyRefreshing ? <RefreshCw className="size-3.5" /> : null}
              Refresh
            </Button>
          </div>
        </div>

        <div className="max-w-full">
          <div className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-2xl border border-line-soft bg-white/[0.04] p-1 sm:rounded-full" role="tablist" aria-label="Status history filter">
            {HISTORY_TABS.map((tab) => {
              const active = historyFilter === tab.id;
              const count = historyCounts?.[tab.countKey];
              return (
                <Button
                  key={tab.id || "all"}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  variant={active ? "light" : "ghost"}
                  size="sm"
                  onClick={() => setHistoryFilter(tab.id)}
                  className="h-8 rounded-full px-3.5 text-[12.5px] font-semibold"
                >
                  {tab.label}
                  {typeof count === "number" ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10.5px] leading-none tabular",
                        active ? "bg-black/10 text-[#0e0e0e]" : "bg-white/[0.07] text-ink-mute",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </Button>
              );
            })}
          </div>
        </div>

        {historyError ? (
          <LoadError message={historyError} onRetry={() => void loadHistory("filter")} />
        ) : historyItems.length === 0 ? (
          <Card>
            <EmptyState
              icon={historyFilter === "attention" ? <CheckCircle2 className="size-5" /> : <History className="size-5" />}
              title={
                historyFilter === "published"
                  ? "No published statuses yet"
                  : historyFilter === "scheduled"
                    ? "No scheduled statuses"
                    : historyFilter === "attention"
                      ? "Nothing needs attention"
                      : "No statuses yet"
              }
              description={
                historyFilter === "published"
                  ? "Post your first status above and it will show up here with its audience and delivery status."
                  : historyFilter === "scheduled"
                    ? "Schedule a status above and it will appear here while it waits to go out."
                    : historyFilter === "attention"
                      ? "Failed, canceled, or unclear status sends will appear here so you can check what happened."
                      : "Published, scheduled, and failed statuses will all be collected here."
              }
              action={
                historyFilter === "published" || historyFilter === "" ? (
                  <Button
                    size="sm"
                    onClick={() => composerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  >
                    Write a status
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => setHistoryFilter("published")}>
                    View published statuses
                  </Button>
                )
              }
            />
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {historyItems.map((item) => (
                <StatusHistoryCard key={item.id} item={item} tz={tz} onOpen={() => setDetail(item)} />
              ))}
            </div>
            <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
              <span className="text-[13.5px] text-ink-mute">
                Showing {historyItems.length.toLocaleString()} of {historyTotal.toLocaleString()} status
                {historyTotal === 1 ? "" : "es"}
              </span>
              {historyItems.length < historyTotal ? (
                <Button variant="secondary" onClick={() => void loadHistory("more")} loading={historyLoadingMore}>
                  {!historyLoadingMore ? <RefreshCw className="size-3.5" /> : null}
                  Load more statuses
                </Button>
              ) : null}
            </div>
          </>
        )}
      </section>

      <StatusDetailModal item={detail} tz={tz} onClose={() => setDetail(null)}
        onChanged={() => { setDetail(null); void loadHistory("manual"); }} />
    </div>
  );
}

function StatusHistoryCard({
  item,
  tz,
  onOpen,
}: {
  item: StatusItem;
  tz: string;
  onOpen: () => void;
}) {
  const media = isMediaStatus(item);
  const bg = item.statusMeta?.backgroundColor || "#315575";
  const fontClass = statusFontClass(item.statusMeta?.font);
  const when = statusDisplayTime(item);
  const itemTz = item.timezone || tz;
  const hasError = item.status === "failed" || item.status === "unknown" || item.status === "canceled";
  const statusWhen =
    item.status === "scheduled" || item.status === "processing" || item.status === "paused"
      ? `For ${formatScheduleTime(item.scheduledFor, itemTz)}`
      : formatTimeAgo(when);

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-surface shadow-card transition hover:border-white/[0.14] hover:shadow-lift">
      <div
        className="relative aspect-[16/10] w-full overflow-hidden"
        style={!media ? { backgroundColor: bg } : undefined}
      >
        {media ? (
          <StatusMediaFrame item={item} />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-4">
            <p className={cn("line-clamp-4 whitespace-pre-wrap text-center text-[16px] font-semibold leading-snug text-white", fontClass)}>
              {item.body || "Text status"}
            </p>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-black/20" />
        <div className="absolute left-3 top-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
            {media ? <MediaKindIcon kind={item.mediaKind} className="size-3" /> : <Type className="size-3" />}
            {media ? (item.mediaKind === "video" ? "Video" : "Image") : "Text"}
          </span>
        </div>
        {media && item.mediaKind === "video" ? (
          <span className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md">
            <Play className="size-3.5 fill-current" />
          </span>
        ) : null}
        {media && item.body ? (
          <p className="absolute bottom-3 left-3 right-3 line-clamp-2 text-[12.5px] font-medium leading-snug text-white drop-shadow">
            {item.body}
          </p>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-white">
              {item.accountLabel || item.accountPhone || "WhatsApp"}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-ink-mute">{statusWhen}</p>
          </div>
          <StatusBadge status={item.status} kind="scheduled" className="shrink-0" />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-mute">
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-3.5" />
            {audienceLabel(item.statusMeta)}
          </span>
          {item.status === "sent" || item.status === "scheduled" ? (
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="size-3.5" />
              {formatTimeOnly(when, itemTz)}
            </span>
          ) : null}
        </div>

        {hasError && item.failureReason ? (
          <p className="line-clamp-2 rounded-xl bg-danger-soft px-2.5 py-2 text-[12px] leading-snug text-danger">
            {item.failureReason}
          </p>
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line-soft pt-3">
          <span className="truncate text-[11.5px] text-ink-mute">{item.sentAt ? formatFullDateTime(item.sentAt, itemTz) : itemTz.replace(/_/g, " ")}</span>
          <Button variant="secondary" size="sm" onClick={onOpen} className="h-8 px-3 text-[12.5px]">
            Details
          </Button>
        </div>
      </div>
    </article>
  );
}

function StatusDetailModal({
  item,
  tz,
  onClose,
  onChanged,
}: {
  item: StatusItem | null;
  tz: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  if (!item) return null;
  const media = isMediaStatus(item);
  const bg = item.statusMeta?.backgroundColor || "#315575";
  const fontClass = statusFontClass(item.statusMeta?.font);
  const itemTz = item.timezone || tz;
  const when = statusDisplayTime(item);
  const title =
    item.status === "sent"
      ? "Published status"
      : item.status === "scheduled" || item.status === "processing" || item.status === "paused"
        ? "Scheduled status"
        : item.status === "failed" || item.status === "unknown"
          ? "Status needs attention"
          : "Status details";

  return (
    <Modal
      open={!!item}
      onClose={onClose}
      size="md"
      title={title}
      description={`${item.accountLabel || item.accountPhone || "WhatsApp"} · ${formatFullDateTime(when, itemTz)}`}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-5">
        <ScheduledActions key={item.id} item={item} timezone={itemTz} kind="Status" allowRetry onChanged={onChanged} />
        <div className="mx-auto w-full max-w-[230px] overflow-hidden rounded-[2rem] border-4 border-white/10 bg-black shadow-pop">
          <div className="relative aspect-[9/16] w-full" style={!media ? { backgroundColor: bg } : undefined}>
            {media ? (
              <StatusMediaFrame item={item} fit="contain" />
            ) : (
              <div className="flex h-full w-full items-center justify-center p-5">
                <p className={cn("whitespace-pre-wrap break-words text-center text-[19px] font-semibold leading-snug text-white", fontClass)}>
                  {item.body || "Text status"}
                </p>
              </div>
            )}
            {media && item.body ? (
              <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/65 px-3 py-2 text-left text-[12px] leading-snug text-white backdrop-blur-md">
                {item.body}
              </div>
            ) : null}
          </div>
        </div>

        <dl className="rounded-2xl border border-line-soft bg-paper/60 px-4">
          <DetailRow label="Status">
            <StatusBadge status={item.status} kind="scheduled" />
          </DetailRow>
          <DetailRow label="Audience">{audienceDetail(item.statusMeta)}</DetailRow>
          <DetailRow label="From number">
            {[item.accountLabel, item.accountPhone ? displayPhone(item.accountPhone) : null].filter(Boolean).join(" · ") ||
              "WhatsApp"}
          </DetailRow>
          <DetailRow label="Created">{formatFullDateTime(item.createdAt, itemTz)}</DetailRow>
          {item.sentAt ? <DetailRow label="Published">{formatFullDateTime(item.sentAt, itemTz)}</DetailRow> : null}
          {item.status === "scheduled" || item.status === "processing" || item.status === "paused" ? (
            <DetailRow label="Scheduled for">{formatScheduleTime(item.scheduledFor, itemTz)}</DetailRow>
          ) : null}
          {item.canceledAt ? <DetailRow label="Canceled">{formatFullDateTime(item.canceledAt, itemTz)}</DetailRow> : null}
          <DetailRow label="Source">{item.source === "dashboard" ? "Dashboard" : item.source}</DetailRow>
          {item.failureReason ? (
            <DetailRow label="Error">
              <span className="text-danger">
                {item.failureReason}
                {item.failureCode ? ` (${item.failureCode})` : ""}
              </span>
            </DetailRow>
          ) : null}
        </dl>
      </div>
    </Modal>
  );
}
