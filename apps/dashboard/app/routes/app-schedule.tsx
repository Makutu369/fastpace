import * as React from "react";
import { Link, useLoaderData, useNavigate, useSearchParams, type LoaderFunctionArgs } from "react-router";
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Info,
  Paperclip,
  Search,
  Send,
  Smartphone,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { MEDIA_LIMITS, mediaKindFromMime } from "@fastpace/shared";
import { api, errorMessage } from "~/lib/api";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import { useEscape, useInterval } from "~/lib/hooks";
import type { Account, Contact, MediaAssetInfo, ScheduledItem } from "~/lib/types";
import { displayPhone, formatScheduleTime, previewPhone, scheduleClock } from "~/lib/format";
import {
  defaultScheduleLocal,
  localInputFromParts,
  quickScheduleLocal,
  quickTimeLabel,
  zonedParts,
  zonedTimeToUtc,
  type QuickTime,
} from "~/lib/datetime";
import { cn, formatBytes, formatNumber, initials, newIdempotencyKey } from "~/lib/utils";
import {
  Alert,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  StatusBadge,
  buttonClasses,
  inputClasses,
} from "~/components/ui";
import { LoadError, MediaKindIcon, UsageMeter } from "~/components/app-bits";
import { DEFAULT_REPEAT, RepeatPicker, computeRepeatDates, type RepeatSettings } from "~/components/repeat-picker";
import { useToast } from "~/components/Toast";

export function meta() {
  return [{ title: "Schedule a message — PaceSend" }];
}

interface AttachmentState {
  asset: MediaAssetInfo;
  previewUrl?: string;
}

const QUICK_TIMES: QuickTime[] = ["in1h", "tonight", "tomorrow9", "monday9"];

export function shouldRevalidate({
  currentUrl,
  nextUrl,
}: {
  currentUrl: URL;
  nextUrl: URL;
}) {
  // The schedule loader only supplies numbers and contacts; recipient query
  // params are applied in the client without refetching those lists.
  return currentUrl.pathname !== nextUrl.pathname;
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const [accountsRes, contactsRes] = await Promise.all([
      serverApi<{ accounts: Account[] }>(request, "/accounts"),
      serverApi<{ contacts: Contact[]; total: number }>(request, "/contacts?limit=200"),
    ]);
    return {
      accounts: accountsRes.accounts,
      contacts: contactsRes.contacts,
      error: null as string | null,
    };
  } catch (err) {
    if (err instanceof ServerApiError) {
      return { accounts: [] as Account[], contacts: [] as Contact[], error: err.message };
    }
    throw err;
  }
}

export default function SchedulePage() {
  const initialData = useLoaderData<typeof loader>();
  const { me, refresh } = useWorkspace();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const queryContactId = searchParams.get("contactId") ?? "";
  const queryAccountId = searchParams.get("accountId") ?? "";
  const queryTo = searchParams.get("to") ?? "";
  const queryName = searchParams.get("name") ?? "";
  const tz = me.workspace.timezone || "UTC";
  const country = me.workspace.country || "";
  const [clockNow, setClockNow] = React.useState(() => new Date());
  useInterval(() => setClockNow(new Date()), 30_000);
  const currentLocalTime = scheduleClock(clockNow, tz);

  const [accounts, setAccounts] = React.useState<Account[]>(() => initialData.accounts);
  const [contacts, setContacts] = React.useState<Contact[]>(() => initialData.contacts);
  const [groups, setGroups] = React.useState<Array<{ id: string; subject: string; participantCount?: number }>>([]);
  const [groupsLoading, setGroupsLoading] = React.useState(false);
  const [selectedGroupJid, setSelectedGroupJid] = React.useState(() => (queryTo.endsWith("@g.us") ? queryTo : ""));
  const [loadError, setLoadError] = React.useState<string | null>(() => initialData.error);

  const [accountId, setAccountId] = React.useState(() => {
    const list = initialData.accounts;
    if (queryAccountId && list.some((a) => a.id === queryAccountId)) return queryAccountId;
    return list.find((a) => a.status === "connected")?.id ?? list[0]?.id ?? "";
  });
  const [recipientMode, setRecipientMode] = React.useState<"contact" | "group" | "manual">(() => {
    if (queryTo.endsWith("@g.us")) return "group";
    if (queryTo) return "manual";
    if (queryContactId && initialData.contacts.some((c) => c.id === queryContactId)) return "contact";
    return initialData.contacts.length === 0 ? "manual" : "contact";
  });
  const [selectedContactId, setSelectedContactId] = React.useState(() => {
    if (queryContactId && initialData.contacts.some((c) => c.id === queryContactId)) return queryContactId;
    return "";
  });
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [contactQuery, setContactQuery] = React.useState("");
  const [manualPhone, setManualPhone] = React.useState(() => (queryTo && !queryTo.endsWith("@g.us") ? queryTo : ""));
  const [namedRecipient, setNamedRecipient] = React.useState<{ to: string; name: string } | null>(() =>
    queryTo && !queryTo.endsWith("@g.us") && queryName ? { to: queryTo, name: queryName } : null,
  );
  const pickerRef = React.useRef<HTMLDivElement>(null);

  const [text, setText] = React.useState("");
  const [attachment, setAttachment] = React.useState<AttachmentState | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [mode, setMode] = React.useState<"later" | "now">("later");
  const [whenLocal, setWhenLocal] = React.useState(() => defaultScheduleLocal(tz));
  const [calMonth, setCalMonth] = React.useState(() => {
    const m = /^(\d{4})-(\d{2})/.exec(defaultScheduleLocal(tz));
    if (m) return { year: Number(m[1]), month: Number(m[2]) };
    const p = zonedParts(new Date(), tz);
    return { year: p.year, month: p.month };
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [repeat, setRepeat] = React.useState<RepeatSettings>(DEFAULT_REPEAT);
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => newIdempotencyKey());

  const refreshData = React.useCallback(async () => {
    try {
      const [accRes, conRes] = await Promise.all([
        api<{ accounts: Account[] }>("/accounts"),
        api<{ contacts: Contact[]; total: number }>("/contacts?limit=200"),
      ]);
      setAccounts(accRes.accounts);
      setContacts(conRes.contacts);
      setLoadError(null);
      setAccountId((prev) => {
        if (prev) return prev;
        if (queryAccountId && accRes.accounts.some((a) => a.id === queryAccountId)) return queryAccountId;
        return accRes.accounts.find((a) => a.status === "connected")?.id ?? accRes.accounts[0]?.id ?? "";
      });
      if (conRes.contacts.length === 0) {
        setRecipientMode("manual");
      } else if (!queryTo && !queryContactId) {
        setRecipientMode((prev) => (prev === "manual" && !manualPhone ? "contact" : prev));
      }
      if (queryContactId && conRes.contacts.some((c) => c.id === queryContactId)) {
        setRecipientMode("contact");
        setSelectedContactId(queryContactId);
      }
    } catch (err) {
      setLoadError(errorMessage(err, "Couldn't load your numbers and contacts."));
    }
  }, [manualPhone, queryAccountId, queryContactId, queryTo]);

  // Apply deeper link changes (contacts, groups, “message” links) without
  // refetching the account/contact lists supplied by the route loader.
  const queryKey = searchParams.toString();
  const loadedQueryRef = React.useRef(queryKey);
  React.useEffect(() => {
    if (loadedQueryRef.current === queryKey) return;
    loadedQueryRef.current = queryKey;
    if (queryAccountId && accounts.some((a) => a.id === queryAccountId)) {
      setAccountId(queryAccountId);
    }
    if (queryTo.endsWith("@g.us")) {
      setRecipientMode("group");
      setSelectedGroupJid(queryTo);
      setManualPhone("");
      setNamedRecipient(null);
    } else if (queryTo) {
      setRecipientMode("manual");
      setManualPhone(queryTo);
      setSelectedGroupJid("");
      setNamedRecipient(queryName ? { to: queryTo, name: queryName } : null);
    } else if (queryContactId && contacts.some((c) => c.id === queryContactId)) {
      setRecipientMode("contact");
      setSelectedContactId(queryContactId);
      setManualPhone("");
      setNamedRecipient(null);
    }
  }, [queryKey, queryAccountId, queryContactId, queryName, queryTo, accounts, contacts]);

  // Close contact picker on outside click / Escape.
  React.useEffect(() => {
    if (!pickerOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [pickerOpen]);
  useEscape(() => setPickerOpen(false), pickerOpen);

  // Revoke any local preview URL when leaving the page.
  const attachmentRef = React.useRef(attachment);
  attachmentRef.current = attachment;
  React.useEffect(() => {
    return () => {
      if (attachmentRef.current?.previewUrl) URL.revokeObjectURL(attachmentRef.current.previewUrl);
    };
  }, []);

  const selectedAccount = React.useMemo(() => accounts?.find((a) => a.id === accountId) ?? null, [accounts, accountId]);
  const selectedContact = React.useMemo(() => contacts?.find((c) => c.id === selectedContactId) ?? null, [contacts, selectedContactId]);
  const accountConnected = selectedAccount?.status === "connected";

  const filteredContacts = React.useMemo(() => {
    if (!contacts) return [];
    const q = contactQuery.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    const list = q
      ? contacts.filter((c) => {
          const nameMatch = (c.name || "").toLowerCase().includes(q);
          const phoneMatch = digits.length > 0 && c.phone.includes(digits);
          return nameMatch || phoneMatch;
        })
      : contacts;
    return list.slice(0, 40);
  }, [contacts, contactQuery]);

  const normalizedManual = React.useMemo(() => previewPhone(manualPhone, country), [manualPhone, country]);
  const manualOptOutContact = React.useMemo(
    () => (normalizedManual && contacts ? contacts.find((c) => c.phone === normalizedManual && c.optedOut) : undefined),
    [contacts, normalizedManual],
  );

  const recipientValue = recipientMode === "contact" ? selectedContact?.phone ?? "" : manualPhone.trim();
  const signature = JSON.stringify([
    accountId,
    recipientMode,
    recipientValue,
    text,
    attachment?.asset.id ?? null,
    mode,
    mode === "later" ? whenLocal : "",
    mode === "later" ? JSON.stringify(repeat) : "",
  ]);
  React.useEffect(() => {
    setIdempotencyKey(newIdempotencyKey());
  }, [signature]);

  const whenUtc = React.useMemo(() => (whenLocal ? zonedTimeToUtc(whenLocal, tz) : null), [whenLocal, tz]);
  const whenInFuture = !!whenUtc && whenUtc.getTime() > Date.now() + 5_000;

  const whenMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(whenLocal);
  const selectedDate = whenMatch
    ? { year: Number(whenMatch[1]), month: Number(whenMatch[2]), day: Number(whenMatch[3]) }
    : null;
  const selectedHour = whenMatch ? Number(whenMatch[4]) : 9;
  const selectedMinute = whenMatch ? Number(whenMatch[5]) : 0;
  const nowParts = zonedParts(new Date(), tz);
  const todayUtc = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(calMonth.year, calMonth.month - 1, 1)));
  const firstWeekday = (new Date(Date.UTC(calMonth.year, calMonth.month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(calMonth.year, calMonth.month, 0)).getUTCDate();
  const calendarDays: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const prevMonthDisabled =
    calMonth.year < nowParts.year || (calMonth.year === nowParts.year && calMonth.month <= nowParts.month);
  const hour12 = selectedHour % 12 || 12;
  const meridiem = selectedHour >= 12 ? "PM" : "AM";
  const minuteOptions = Array.from(new Set([...Array.from({ length: 12 }, (_, i) => i * 5), selectedMinute])).sort(
    (a, b) => a - b,
  );

  function setWhenDate(year: number, month: number, day: number) {
    setWhenLocal(localInputFromParts(year, month, day, selectedHour, selectedMinute));
  }
  function setWhenTime(hour: number, minute: number) {
    const d = selectedDate ?? { year: nowParts.year, month: nowParts.month, day: nowParts.day };
    setWhenLocal(localInputFromParts(d.year, d.month, d.day, hour, minute));
  }
  function applyQuickTime(q: QuickTime) {
    const next = quickScheduleLocal(q, tz);
    setWhenLocal(next);
    const m = /^(\d{4})-(\d{2})/.exec(next);
    if (m) setCalMonth({ year: Number(m[1]), month: Number(m[2]) });
  }
  function shiftMonth(delta: number) {
    setCalMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month - 1 + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
    });
  }

  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const pendingLimit = me.plan.limits.maxPendingScheduled === undefined ? 25 : me.plan.limits.maxPendingScheduled;
  const remainingMessages =
    messagesLimit == null ? null : Math.max(0, messagesLimit - me.usage.messagesSent - me.usage.pendingScheduled);
  const queueFull = pendingLimit != null && me.usage.pendingScheduled >= pendingLimit;
  const outOfQuota = remainingMessages != null && remainingMessages <= 0;
  const groupLimit = me.plan.limits.maxGroupPostsPerMonth ?? null;
  const groupPostsUsed = me.usage.groupPostsThisMonth;
  const groupBlocked = groupLimit != null && groupPostsUsed >= groupLimit;
  const isGroupRecipient = recipientMode === "group";
  const quotaBlocked = isGroupRecipient ? groupBlocked : queueFull || outOfQuota;

  async function handleFile(file: File | null | undefined) {
    setUploadError(null);
    if (!file) return;
    if (attachment) {
      setUploadError("Only one attachment is allowed per message. Remove the current file first.");
      return;
    }
    const kind = mediaKindFromMime(file.type || "");
    const max = MEDIA_LIMITS[kind] ?? MEDIA_LIMITS.document;
    if (file.size <= 0) {
      setUploadError("That file is empty. Choose another one.");
      return;
    }
    if (file.size > max) {
      setUploadError(`That ${kind} is too large (${formatBytes(file.size)}). The limit is ${formatBytes(max)}.`);
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", kind);
      const res = await api<{ asset: MediaAssetInfo }>("/media", { method: "POST", body: form });
      const previewUrl = kind === "image" && file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
      setAttachment({ asset: res.asset, previewUrl });
    } catch (err) {
      setUploadError(errorMessage(err, "Upload failed. Try choosing the file again."));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removeAttachment() {
    if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    setAttachment(null);
    setUploadError(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!selectedAccount) {
      setFormError("Choose which WhatsApp number to send from.");
      return;
    }
    let to: string;
    if (recipientMode === "contact") {
      if (!selectedContact) {
        setFormError("Choose a contact, or enter a phone number manually.");
        return;
      }
      if (selectedContact.optedOut) {
        setFormError("This contact has opted out of WhatsApp messages. Pick someone else, or resubscribe them from Contacts if they asked.");
        return;
      }
      to = selectedContact.phone;
    } else if (recipientMode === "group") {
      if (!selectedGroupJid) {
        setFormError("Choose a WhatsApp group to send to.");
        return;
      }
      to = selectedGroupJid;
    } else if (namedRecipient) {
      to = namedRecipient.to;
    } else {
      if (!normalizedManual) {
        setFormError("Enter a valid phone number, including the country code if outside your workspace country.");
        return;
      }
      if (manualOptOutContact) {
        setFormError("That number belongs to a contact who has opted out of WhatsApp messages.");
        return;
      }
      to = normalizedManual;
    }
    if (!text.trim() && !attachment) {
      setFormError("Write a message or attach a file before continuing.");
      return;
    }
    if (mode === "now" && !accountConnected) {
      setFormError("Send now needs a connected WhatsApp number. Reconnect your number, or schedule it for later so it sends once you're back online.");
      return;
    }
    let scheduledFor: string;
    if (mode === "now") {
      scheduledFor = new Date(Date.now() + 1000).toISOString();
    } else {
      if (!whenLocal || !whenUtc) {
        setFormError("Pick a date and time to schedule this message.");
        return;
      }
      if (!whenInFuture) {
        setFormError("That time has already passed. Choose a time a little further in the future.");
        return;
      }
      scheduledFor = whenUtc.toISOString();
    }

    setSubmitting(true);
    try {
      const targetDates =
        mode === "later" && whenUtc && repeat.frequency !== "none"
          ? computeRepeatDates(whenUtc, repeat)
          : [new Date(scheduledFor)];

      let firstScheduled: ScheduledItem | null = null;
      let deduplicated = false;
      for (let i = 0; i < targetDates.length; i++) {
        const dt = targetDates[i];
        const key = i === 0 ? idempotencyKey : `${idempotencyKey}_${i}`;
        const res = await api<{ scheduled: ScheduledItem; deduplicated?: boolean }>("/scheduled", {
          method: "POST",
          body: {
            accountId: selectedAccount.id,
            to,
            text: text.trim() ? text.trim() : undefined,
            mediaAssetId: attachment?.asset.id,
            scheduledFor: dt.toISOString(),
            timezone: tz,
            idempotencyKey: key,
          },
        });
        if (!firstScheduled) {
          firstScheduled = res.scheduled;
          deduplicated = Boolean(res.deduplicated);
        }
      }
      let scheduled = firstScheduled!;
      let immediateNote: string | null = null;
      if (mode === "now") {
        try {
          const started = await api<{ scheduled: ScheduledItem }>(`/scheduled/${scheduled.id}/send-now`, { method: "POST" });
          scheduled = started.scheduled;
        } catch (err) {
          immediateNote = errorMessage(err, "It will go out on the next worker tick instead.");
        }
      }
      try {
        await refresh();
      } catch {
        // Quota refresh is best-effort.
      }
      if (immediateNote) {
        toast.info(`Message queued. ${immediateNote}`);
      } else if (mode === "now") {
        toast.success("Sending now — watch your messages for delivery.");
      } else if (targetDates.length > 1) {
        toast.success(`Scheduled ${targetDates.length} repeating messages starting ${formatScheduleTime(scheduled.scheduledFor, tz)}.`);
      } else {
        toast.success(`Scheduled for ${formatScheduleTime(scheduled.scheduledFor, tz)}.`);
        if (deduplicated) toast.info("We noticed this was a duplicate click, so only one copy was scheduled.");
      }
      navigate(`/app/queue?tab=all&highlight=${scheduled.id}`);
    } catch (err) {
      setFormError(errorMessage(err, "We couldn't schedule this message. Please try again."));
      setSubmitting(false);
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => void refreshData()} />;
  }

  if (accounts.length === 0) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Schedule a message" description="Connect a WhatsApp number to start scheduling." />
        <Card className="mt-6">
          <EmptyState
            icon={<Smartphone className="size-5" />}
            title="Connect a WhatsApp number first"
            description="Link your business number by scanning a QR code with WhatsApp on your phone. It takes about a minute, and then you can schedule your first message."
            action={
              <Link to="/app/accounts" className={buttonClasses({ variant: "primary" })}>
                Connect a number
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const recipientLabel =
    recipientMode === "contact"
      ? selectedContact
        ? `${selectedContact.name ? `${selectedContact.name} · ` : ""}${displayPhone(selectedContact.phone)}`
        : ""
      : normalizedManual
        ? displayPhone(normalizedManual)
        : manualPhone.trim();
  const previewTime = mode === "now" ? "Sending now" : whenUtc && whenInFuture ? formatScheduleTime(whenUtc.toISOString(), tz) : "Pick a time";

  return (
    <div>
      <PageHeader
        title="Schedule a message"
        description="Write it now. PaceSend sends it at the right moment, with human pacing and opt-out protection built in."
        actions={
          <Link to="/app/queue" className={buttonClasses({ variant: "secondary", size: "md" })}>
            <Clock3 className="size-4" /> View messages
          </Link>
        }
      />

      {quotaBlocked ? (
        <Alert
          tone="warn"
          className="mt-6"
          title={
            isGroupRecipient
              ? groupLimit === 0
                ? "Group posts aren't included in your plan"
                : "You've reached this month's group post limit"
              : outOfQuota
                ? "You've reached this month's message limit"
                : "You've scheduled the maximum messages"
          }
          action={
            <Link to="/app/billing" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              View plans
            </Link>
          }
        >
          {isGroupRecipient
            ? groupLimit === 0
              ? `Your ${me.plan.name} plan doesn't include group posts. Upgrade to post in groups.`
              : `Your ${me.plan.name} plan includes ${formatNumber(groupLimit ?? 0)} group posts a month, and you've used ${formatNumber(groupPostsUsed)}. Upgrade or wait until next month.`
            : outOfQuota
              ? `Your ${me.plan.name} plan includes ${formatNumber(messagesLimit ?? 0)} messages a month, and ${formatNumber(me.usage.pendingScheduled)} are already queued. Upgrade or wait for messages to send.`
              : `Your ${me.plan.name} plan allows ${formatNumber(pendingLimit ?? 0)} queued messages at a time. Wait for a few to send, or upgrade to schedule more at once.`}
        </Alert>
      ) : null}

      <form onSubmit={onSubmit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px]" noValidate>
        <div className="min-w-0 space-y-5">
          {/* Recipient & sender */}
          <Card>
            <CardHeader title="Who is it for?" description="Pick a saved contact or type a number. One message at a time keeps things personal." />
            <div className="space-y-4 px-5 pb-5 sm:px-6 sm:pb-6">
              <Field
                label="Send from"
                htmlFor="account"
                action={selectedAccount ? <StatusBadge status={selectedAccount.status} kind="account" /> : undefined}
              >
                <Select id="account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                      {a.phone ? ` · ${displayPhone(a.phone)}` : ""} ·{" "}
                      {a.status === "connected" ? "Connected" : a.status.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
              </Field>

              {!accountConnected && selectedAccount ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-warn/20 bg-warn-soft px-3.5 py-2.5 text-[14.5px] leading-relaxed text-warn">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  <div>
                    This number isn&apos;t connected right now. You can still schedule the message — it will pause safely and send once you{" "}
                    <Link to={`/app/accounts/${selectedAccount.id}`} className="font-semibold underline underline-offset-2">
                      reconnect it
                    </Link>
                    .
                  </div>
                </div>
              ) : null}

              <Field
                label="Send to"
                action={
                  <div
                    className="inline-flex rounded-full border border-line-soft bg-white/[0.03] p-0.5"
                    role="group"
                    aria-label="Recipient type"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setRecipientMode("contact");
                        setManualPhone("");
                        setSelectedGroupJid("");
                      }}
                      aria-pressed={recipientMode === "contact"}
                      className={cn(
                        "inline-flex h-7 items-center rounded-full px-2.5 text-[12.5px] font-semibold transition",
                        recipientMode === "contact"
                          ? "bg-white text-[#0e0e0e]"
                          : "text-ink-mute hover:text-ink",
                      )}
                    >
                      Contact
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRecipientMode("group");
                        setSelectedContactId("");
                        setManualPhone("");
                        if (selectedAccount && groups.length === 0 && !groupsLoading) {
                          setGroupsLoading(true);
                          api<{ groups: typeof groups }>(`/accounts/${encodeURIComponent(selectedAccount.id)}/wa-groups`)
                            .then((res) => setGroups(res.groups ?? []))
                            .catch(() => setGroups([]))
                            .finally(() => setGroupsLoading(false));
                        }
                      }}
                      aria-pressed={recipientMode === "group"}
                      className={cn(
                        "inline-flex h-7 items-center rounded-full px-2.5 text-[12.5px] font-semibold transition",
                        recipientMode === "group"
                          ? "bg-white text-[#0e0e0e]"
                          : "text-ink-mute hover:text-ink",
                      )}
                    >
                      Group
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRecipientMode("manual");
                        setSelectedContactId("");
                        setSelectedGroupJid("");
                      }}
                      aria-pressed={recipientMode === "manual"}
                      className={cn(
                        "inline-flex h-7 items-center rounded-full px-2.5 text-[12.5px] font-semibold transition",
                        recipientMode === "manual"
                          ? "bg-white text-[#0e0e0e]"
                          : "text-ink-mute hover:text-ink",
                      )}
                    >
                      Number
                    </button>
                  </div>
                }
                hint={
                  recipientMode === "contact" && selectedContact?.consentSource ? (
                    <>Consent recorded: {selectedContact.consentSource}</>
                  ) : recipientMode === "manual" && normalizedManual ? (
                    <>Will be saved as {displayPhone(normalizedManual)}</>
                  ) : recipientMode === "manual" ? (
                    "Include the country code for numbers outside your workspace country."
                  ) : undefined
                }
                error={
                  recipientMode === "contact" && selectedContact?.optedOut
                    ? "This contact has opted out of WhatsApp messages. Choose someone else, or resubscribe them from Contacts if they asked."
                    : recipientMode === "manual" && manualOptOutContact
                      ? "That number belongs to an opted-out contact."
                      : undefined
                }
              >
                {recipientMode === "group" ? (
                  <div className="space-y-2">
                    <Select
                      value={selectedGroupJid}
                      onChange={(e) => setSelectedGroupJid(e.target.value)}
                      disabled={groupsLoading}
                      aria-label="Choose a WhatsApp group"
                    >
                      <option value="">
                        {groupsLoading
                          ? "Loading WhatsApp groups…"
                          : groups.length === 0
                            ? "No groups loaded yet — click Sync below"
                            : "Choose a WhatsApp group…"}
                      </option>
                      {queryTo.endsWith("@g.us") && !groups.some((g) => g.id === queryTo) ? (
                        <option value={selectedGroupJid || queryTo}>{queryName || queryTo}</option>
                      ) : null}
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.subject}
                          {g.participantCount ? ` (${g.participantCount})` : ""}
                        </option>
                      ))}
                    </Select>
                    <div className="flex items-center justify-between text-[12px] text-ink-mute">
                      <span>Groups are pulled from the selected WhatsApp number.</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedAccount) return;
                          setGroupsLoading(true);
                          api<{ groups: typeof groups }>(`/accounts/${encodeURIComponent(selectedAccount.id)}/wa-groups?refresh=true`)
                            .then((res) => setGroups(res.groups ?? []))
                            .catch(() => setGroups([]))
                            .finally(() => setGroupsLoading(false));
                        }}
                        className="inline-flex h-7 items-center rounded-full px-2.5 font-medium text-ink-soft transition hover:bg-white/[0.06] hover:text-white"
                      >
                        {groupsLoading ? "Syncing…" : "Sync groups"}
                      </button>
                    </div>
                  </div>
                ) : recipientMode === "manual" && namedRecipient ? (
                  <div className={cn(inputClasses, "flex h-10 items-center justify-between gap-2.5")}>
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-ink-soft">
                        {initials(namedRecipient.name)}
                      </span>
                      <span className="truncate text-[14.5px] font-medium text-white">
                        {namedRecipient.name}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNamedRecipient(null);
                        setManualPhone("");
                      }}
                      className="inline-flex h-7 items-center rounded-full px-2.5 text-[12px] font-medium text-ink-mute transition hover:bg-white/[0.06] hover:text-white"
                    >
                      Change
                    </button>
                  </div>
                ) : recipientMode === "contact" ? (
                  <div ref={pickerRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen((o) => !o);
                        setContactQuery("");
                      }}
                      aria-haspopup="listbox"
                      aria-expanded={pickerOpen}
                      className={cn(inputClasses, "flex h-11.5 items-center justify-between gap-2.5 rounded-full text-left", !selectedContact && "text-ink-mute")}
                    >
                      {selectedContact ? (
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-bold text-ink-soft">
                            {initials(selectedContact.name || selectedContact.phone)}
                          </span>
                          <span className="truncate text-[15.5px] font-medium text-ink">
                            {selectedContact.name ? `${selectedContact.name} · ` : ""}
                            {displayPhone(selectedContact.phone)}
                          </span>
                        </span>
                      ) : (
                        <span className="truncate text-[15.5px]">Choose a contact…</span>
                      )}
                      <ChevronDown className="size-4 shrink-0 text-ink-mute" />
                    </button>
                    {pickerOpen ? (
                      <div className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
                        <div className="border-b border-line-soft p-2">
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-mute" />
                            <input
                              autoFocus
                              value={contactQuery}
                              onChange={(e) => setContactQuery(e.target.value)}
                              placeholder="Search contacts by name or number"
                              className={cn(inputClasses, "h-9 pl-9 text-[15px]")}
                            />
                          </div>
                        </div>
                        <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
                          {filteredContacts.map((c) => {
                            const active = c.id === selectedContactId;
                            return (
                              <li key={c.id}>
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={active}
                                  disabled={c.optedOut}
                                  onClick={() => {
                                    setSelectedContactId(c.id);
                                    setPickerOpen(false);
                                  }}
                                  className={cn(
                                    "flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-[15px] transition",
                                    c.optedOut ? "cursor-not-allowed opacity-55" : "hover:bg-white/[0.06]",
                                    active && "bg-white/[0.08]",
                                  )}
                                >
                                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-paper-deep text-[13px] font-bold text-ink-soft">
                                    {initials(c.name || c.phone)}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium text-ink">{c.name || displayPhone(c.phone)}</span>
                                    <span className="block truncate text-[13.5px] text-ink-mute">
                                      {displayPhone(c.phone)}
                                      {c.optedOut ? " · opted out" : ""}
                                    </span>
                                  </span>
                                  {active ? <Check className="size-4 shrink-0 text-white" /> : null}
                                </button>
                              </li>
                            );
                          })}
                          {filteredContacts.length === 0 ? (
                            <li className="px-3 py-5 text-center text-[14.5px] text-ink-mute">
                              No contacts match “{contactQuery}”. Try a different search or enter the number manually.
                            </li>
                          ) : null}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Input
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      placeholder={country === "NG" ? "e.g. 0803 123 4567" : "e.g. +1 555 123 4567"}
                      value={manualPhone}
                      onChange={(e) => setManualPhone(e.target.value)}
                    />
                    {manualPhone.trim() && !normalizedManual ? (
                      <p className="text-[14px] text-ink-mute">Keep typing — we&apos;ll format the number as you go.</p>
                    ) : null}
                  </div>
                )}
              </Field>

            </div>
          </Card>

          {/* Message */}
          <Card>
            <CardHeader
              title="Write your message"
              description="Text plus an optional photo or file — like a receipt or menu."
            />
            <div className="px-5 pb-5 sm:px-6 sm:pb-6">
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                onChange={(e) => void handleFile(e.target.files?.[0])}
                accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                aria-label="Attach a file"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void handleFile(e.dataTransfer.files?.[0]);
                }}
                className={cn(
                  "rounded-2xl border bg-white/[0.03] transition",
                  dragging ? "border-white/30 bg-white/[0.06]" : "border-white/[0.07] focus-within:border-white/20",
                )}
              >
                {attachment || uploading ? (
                  <div className="px-3 pt-3">
                    {attachment ? (
                      <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2 pr-2.5">
                        {attachment.previewUrl ? (
                          <img
                            src={attachment.previewUrl}
                            alt={attachment.asset.filename}
                            className="size-12 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-ink-soft">
                            <MediaKindIcon kind={attachment.asset.kind} className="size-5" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold text-ink">{attachment.asset.filename}</div>
                          <div className="mt-0.5 text-[13.5px] text-ink-mute">{formatBytes(attachment.asset.size)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={removeAttachment}
                          aria-label="Remove attachment"
                          className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-white"
                        >
                          <X className="size-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 px-1 py-1 text-[14px] text-ink-mute">
                        <span className="size-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                        Uploading…
                      </div>
                    )}
                  </div>
                ) : null}

                <textarea
                  aria-label="Message text"
                  placeholder="Hi Ada, your order is ready for pickup. We close at 6 PM today."
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={4096}
                  rows={5}
                  className="block min-h-[132px] w-full resize-none bg-transparent px-4 pt-4 pb-2 text-[16px] leading-relaxed text-ink placeholder:text-ink-mute/70 focus:outline-none"
                />

                <div className="flex items-center justify-between gap-2 px-3 pb-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading || !!attachment}
                    aria-label="Attach a file"
                    title="Attach a photo or file"
                    className="flex size-9 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {uploading ? (
                      <span className="size-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                    ) : (
                      <Paperclip className="size-[18px]" />
                    )}
                  </button>
                  <span className="pr-1 text-[13.5px] tabular text-ink-mute">{text.length} / 4096</span>
                </div>
              </div>

              {uploadError ? (
                <p className="mt-2 flex items-start gap-1.5 text-[14.5px] font-medium text-danger" role="alert">
                  <Info className="mt-0.5 size-3.5 shrink-0" /> {uploadError}
                </p>
              ) : null}

              <p className="mt-2 text-[13px] leading-relaxed text-ink-mute">
                Image up to 5 MB · video or audio up to 16 MB · document up to 20 MB. One attachment per message.
              </p>
            </div>
          </Card>

          {/* Live preview — mobile keeps the bubble close to the composer */}
          <div className="lg:hidden">
            <MessagePreview
              account={selectedAccount}
              text={text}
              attachment={attachment}
              recipient={recipientLabel}
              timeLabel={previewTime}
              compact
            />
          </div>

          {/* Timing */}
          <Card>
            <CardHeader
              title="When should it send?"
              description={`Times are in your workspace timezone: ${tz.replace(/_/g, " ")} (currently ${currentLocalTime}).`}
            />
            <div className="space-y-5 px-5 pb-5 sm:px-6 sm:pb-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div
                  className="inline-flex w-full rounded-full border border-white/[0.07] bg-white/[0.03] p-1 sm:w-auto"
                  role="group"
                  aria-label="When to send"
                >
                  <button
                    type="button"
                    onClick={() => setMode("later")}
                    aria-pressed={mode === "later"}
                    className={cn(
                      "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold transition sm:flex-none",
                      mode === "later" ? "bg-white text-[#0e0e0e]" : "text-ink-mute hover:text-ink",
                    )}
                  >
                    <CalendarClock className="size-4" /> Schedule for later
                  </button>
                  <button
                    type="button"
                    disabled={!accountConnected}
                    onClick={() => setMode("now")}
                    aria-pressed={mode === "now"}
                    className={cn(
                      "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none",
                      mode === "now" ? "bg-white text-[#0e0e0e]" : "text-ink-mute hover:text-ink",
                    )}
                  >
                    <Zap className="size-4" /> Send now
                  </button>
                </div>
                <span className="text-[14px] text-ink-mute">
                  {mode === "later"
                    ? "Pick a day and time."
                    : accountConnected
                      ? "Starts within a few seconds."
                      : "Needs a connected number."}
                </span>
              </div>

              {mode === "later" ? (
                <div className="space-y-4">
                  {whenUtc && whenInFuture ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.04] px-3.5 py-3">
                      <Clock3 className="mt-0.5 size-4 shrink-0 text-ink-mute" aria-hidden="true" />
                      <div className="min-w-0 text-[13.5px] leading-relaxed">
                        <span className="text-ink-mute">Sends </span>
                        <span className="font-semibold text-ink">{formatScheduleTime(whenUtc.toISOString(), tz)}</span>
                        {repeat.frequency !== "none" ? (
                          <>
                            <span className="text-ink-mute"> and repeats </span>
                            <span className="font-semibold text-ink">
                              {repeat.frequency === "daily"
                                ? "every day"
                                : repeat.frequency === "weekdays"
                                  ? "every weekday"
                                  : repeat.frequency === "weekly"
                                    ? repeat.weekdays.length === 0
                                      ? "every week"
                                      : `every ${repeat.weekdays.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}`
                                    : "every month"}
                            </span>
                            {repeat.times.length > 0 ? (
                              <span className="text-ink-mute">
                                {" "}
                                (plus {repeat.times.length} extra time{repeat.times.length === 1 ? "" : "s"} each day)
                              </span>
                            ) : null}
                            <span className="text-ink-mute"> · {repeat.count}× total</span>
                          </>
                        ) : (
                          <span className="text-ink-mute"> · once</span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <RepeatPicker settings={repeat} onChange={setRepeat} startDate={whenUtc} timeZone={tz} />
                  <div className="flex flex-wrap gap-2">
                    {QUICK_TIMES.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => applyQuickTime(q)}
                        className="h-9 rounded-full border border-white/[0.07] bg-white/[0.03] px-3.5 text-[14px] font-medium text-ink-soft transition hover:border-white/20 hover:bg-white/[0.07] hover:text-ink"
                      >
                        {quickTimeLabel(q)}
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_200px]">
                    <div
                      className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 sm:p-4"
                      role="group"
                      aria-label="Choose a date"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[15.5px] font-semibold text-ink">{monthLabel}</div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => shiftMonth(-1)}
                            disabled={prevMonthDisabled}
                            aria-label="Previous month"
                            className="flex size-8 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <ChevronLeft className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => shiftMonth(1)}
                            aria-label="Next month"
                            className="flex size-8 items-center justify-center rounded-full text-ink-mute transition hover:bg-white/[0.08] hover:text-ink"
                          >
                            <ChevronRight className="size-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[12.5px] font-medium text-ink-mute">
                        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                          <div key={d} className="py-1">
                            {d}
                          </div>
                        ))}
                      </div>
                      <div className="mt-1 grid grid-cols-7 gap-1">
                        {calendarDays.map((day, i) => {
                          if (!day) return <div key={`blank-${i}`} />;
                          const cellUtc = Date.UTC(calMonth.year, calMonth.month - 1, day);
                          const isPast = cellUtc < todayUtc;
                          const isToday = cellUtc === todayUtc;
                          const isSelected =
                            selectedDate?.year === calMonth.year &&
                            selectedDate?.month === calMonth.month &&
                            selectedDate?.day === day;
                          return (
                            <button
                              key={`${calMonth.year}-${calMonth.month}-${day}`}
                              type="button"
                              disabled={isPast}
                              onClick={() => setWhenDate(calMonth.year, calMonth.month, day)}
                              aria-label={`${monthLabel} ${day}`}
                              aria-pressed={isSelected}
                              className={cn(
                                "flex h-9 items-center justify-center rounded-full text-[14px] transition",
                                isSelected
                                  ? "bg-white font-semibold text-[#0e0e0e]"
                                  : isPast
                                    ? "cursor-not-allowed text-ink-mute/30"
                                    : cn(
                                        "text-ink-soft hover:bg-white/[0.08] hover:text-white",
                                        isToday && "font-semibold text-white",
                                      ),
                              )}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-col gap-3">
                      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 sm:p-4">
                        <div className="text-[13.5px] font-medium text-ink-mute">Time</div>
                        <div className="mt-2 grid grid-cols-3 gap-1.5">
                          <select
                            aria-label="Hour"
                            value={hour12}
                            onChange={(e) => {
                              const h12 = Number(e.target.value);
                              setWhenTime((h12 % 12) + (meridiem === "PM" ? 12 : 0), selectedMinute);
                            }}
                            className="h-10 w-full min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2 text-[14.5px] text-white focus:border-white/20 focus:outline-none [&>option]:bg-[#141414] [&>option]:text-white"
                          >
                            {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="Minute"
                            value={selectedMinute}
                            onChange={(e) => setWhenTime(selectedHour, Number(e.target.value))}
                            className="h-10 w-full min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2 text-[14.5px] text-white focus:border-white/20 focus:outline-none [&>option]:bg-[#141414] [&>option]:text-white"
                          >
                            {minuteOptions.map((m) => (
                              <option key={m} value={m}>
                                {String(m).padStart(2, "0")}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label="AM or PM"
                            value={meridiem}
                            onChange={(e) => {
                              const next = e.target.value === "PM" ? "PM" : "AM";
                              setWhenTime((hour12 % 12) + (next === "PM" ? 12 : 0), selectedMinute);
                            }}
                            className="h-10 w-full min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.04] px-2 text-[14.5px] text-white focus:border-white/20 focus:outline-none [&>option]:bg-[#141414] [&>option]:text-white"
                          >
                            <option value="AM">AM</option>
                            <option value="PM">PM</option>
                          </select>
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 text-[14px] leading-relaxed sm:p-4">
                        <div className="text-ink-mute">Scheduled for</div>
                        <div className="mt-1 font-semibold text-ink">
                          {whenUtc && whenInFuture ? formatScheduleTime(whenUtc.toISOString(), tz) : "Pick a future time"}
                        </div>
                        <div className="mt-0.5 text-[13px] text-ink-mute">
                          {tz.replace(/_/g, " ")} · now {currentLocalTime}
                        </div>
                        <div className="mt-1 text-[12.5px] text-ink-mute">
                          Defaults to about an hour from now.
                        </div>
                      </div>
                    </div>
                  </div>

                  {!whenInFuture ? (
                    <p className="flex items-center gap-1.5 text-[14px] font-medium text-danger">
                      <Info className="size-3.5 shrink-0" /> Choose a time in the future.
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[14.5px] leading-relaxed text-ink-soft">
                  <Send className="mt-0.5 size-3.5 shrink-0 text-ink-mute" />
                  <span>
                    We&apos;ll queue this the moment you press <span className="font-semibold text-ink">Send now</span>. It normally goes out
                    within a few seconds, after any earlier messages in the queue for {selectedAccount?.label ?? "this number"}.
                  </span>
                </div>
              )}
            </div>
          </Card>

          {formError ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-danger/15 bg-danger-soft px-4 py-3 text-[15px] font-medium text-danger" role="alert">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="hidden flex-col-reverse gap-2 sm:flex sm:flex-row sm:items-center sm:justify-between">
            <Link to="/app/queue" className={buttonClasses({ variant: "ghost", size: "md" })}>
              Cancel
            </Link>
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              <Button
                type="submit"
                size="lg"
                loading={submitting}
                disabled={uploading || quotaBlocked || (!whenInFuture && mode === "later")}
                className="min-w-[200px]"
              >
                {!submitting ? mode === "now" ? <Send className="size-4" /> : <CalendarClock className="size-4" /> : null}
                {submitting ? (mode === "now" ? "Starting…" : "Scheduling…") : mode === "now" ? "Send now" : "Schedule message"}
              </Button>
              <span className="text-center text-[13.5px] text-ink-mute sm:text-right">
                {mode === "now" ? "Sends from " : "Will be sent from "}
                {selectedAccount?.label ?? "your number"}
              </span>
            </div>
          </div>

          {/* Sticky mobile action bar */}
          <div className="sticky bottom-0 z-20 -mx-4 border-t border-line-soft bg-paper-deep/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:hidden">
            <div className="mb-2 flex items-center justify-between gap-2 text-[13px] text-ink-mute">
              <span className="truncate">
                {selectedAccount?.label ?? "Your number"} ·{" "}
                {mode === "now" ? "Send now" : whenUtc && whenInFuture ? formatScheduleTime(whenUtc.toISOString(), tz) : "Pick a time"}
              </span>
              <Link to="/app/queue" className="shrink-0 font-medium text-ink-soft transition hover:text-white">
                Cancel
              </Link>
            </div>
            <Button
              type="submit"
              size="lg"
              loading={submitting}
              disabled={uploading || quotaBlocked || (!whenInFuture && mode === "later")}
              className="w-full"
            >
              {!submitting ? mode === "now" ? <Send className="size-4" /> : <CalendarClock className="size-4" /> : null}
              {submitting ? (mode === "now" ? "Starting…" : "Scheduling…") : mode === "now" ? "Send now" : "Schedule message"}
            </Button>
          </div>
        </div>

        {/* Live preview */}
        <div className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="hidden lg:block">
            <MessagePreview
              account={selectedAccount}
              text={text}
              attachment={attachment}
              recipient={recipientLabel}
              timeLabel={previewTime}
            />
          </div>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-ink">Your sending allowance</h3>
              <Link to="/app/billing" className="text-[14px] font-semibold text-brand-bright hover:underline">
                {me.plan.name} plan
              </Link>
            </div>
            {isGroupRecipient ? (
              <>
                <UsageMeter used={groupPostsUsed} limit={groupLimit} className="mt-3" />
                <p className="mt-2 text-[14px] leading-relaxed text-ink-mute">
                  {groupLimit == null
                    ? `Unlimited group posts on your ${me.plan.name} plan.`
                    : `${formatNumber(groupLimit)} group post${groupLimit === 1 ? "" : "s"} included this month; ${formatNumber(Math.max(0, groupLimit - groupPostsUsed))} left.`}
                </p>
              </>
            ) : (
              <>
                <UsageMeter used={me.usage.messagesSent + me.usage.pendingScheduled} limit={messagesLimit} className="mt-3" />
                <p className="mt-2 text-[14px] leading-relaxed text-ink-mute">
                  {remainingMessages == null
                    ? `Unlimited scheduled messages on your ${me.plan.name} plan.`
                    : `${formatNumber(remainingMessages)} message${remainingMessages === 1 ? "" : "s"} left this month, including queued ones.`}{" "}
                  {pendingLimit == null
                    ? "No queue limit."
                    : queueFull
                      ? `${formatNumber(pendingLimit)} queued now.`
                      : `${formatNumber(me.usage.pendingScheduled)} of ${formatNumber(pendingLimit)} scheduled slots used.`}
                </p>
              </>
            )}
          </Card>

          <div className="flex items-start gap-2.5 rounded-lg border border-white/[0.05] bg-surface px-3.5 py-3 text-[14px] leading-relaxed text-ink-soft">
            <Upload className="mt-0.5 size-3.5 shrink-0 text-ink-mute" />
            <span>
              <span className="font-semibold text-ink">Number safety:</span> messages from each number go out one at a time with a{" "}
              {selectedAccount?.pacingSeconds ?? 3}-second gap. If your phone goes offline, the queue pauses until you reconnect.
            </span>
          </div>
        </div>
      </form>
    </div>
  );
}

function MessagePreview({
  account,
  text,
  attachment,
  recipient,
  timeLabel,
  compact = false,
}: {
  account: Account | null | undefined;
  text: string;
  attachment: AttachmentState | null;
  recipient: string;
  timeLabel: string;
  compact?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#141414] shadow-card">
      <div className="flex items-center gap-2.5 bg-[#1e1e1e] px-4 py-3 text-white">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10">
          <Smartphone className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15.5px] font-semibold">{account?.label || "Your business"}</div>
          <div className="truncate text-[13px] text-ink-mute">
            {account?.phone ? displayPhone(account.phone) : "WhatsApp number"}
          </div>
        </div>
        {compact ? (
          <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-mute">
            Preview
          </span>
        ) : null}
      </div>
      <div className={cn("relative bg-[#171717] p-4", compact ? "min-h-[190px]" : "min-h-[340px]")}>
        <div className="relative">
          <div className="mb-3 flex justify-center">
            <span className="max-w-full truncate rounded-md bg-white/[0.06] px-2.5 py-1 text-[12.5px] font-medium text-ink-mute">
              {recipient ? `To ${recipient}` : "Choose a recipient"}
            </span>
          </div>
          {text.trim() || attachment ? (
            <div className="ml-auto w-fit max-w-[88%] rounded-lg rounded-tr-sm bg-[#2a2a2a] px-3 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.3)]">
              {attachment?.previewUrl ? (
                <img
                  src={attachment.previewUrl}
                  alt={attachment.asset.filename}
                  className="mb-1.5 max-h-52 w-full rounded-lg object-cover"
                />
              ) : attachment ? (
                <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-black/20 px-2.5 py-2">
                  <MediaKindIcon kind={attachment.asset.kind} className="size-5 shrink-0 text-white" />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-white">{attachment.asset.filename}</div>
                    <div className="text-[12.5px] text-ink-mute">{formatBytes(attachment.asset.size)}</div>
                  </div>
                </div>
              ) : null}
              {text.trim() ? (
                <p className="whitespace-pre-wrap break-words text-[15px] leading-snug text-white">{text}</p>
              ) : null}
              <div className="mt-1 flex items-center justify-end gap-1 text-[12px] text-ink-mute">
                <span>{timeLabel}</span>
                <Check className="size-3" />
                <Check className="-ml-2 size-3" />
              </div>
            </div>
          ) : (
            <div className="mx-auto mt-8 max-w-[220px] rounded-lg border border-white/[0.07] bg-white/[0.03] px-4 py-6 text-center text-[14px] leading-relaxed text-ink-mute sm:mt-12">
              Your message preview will appear here as you type or attach a file.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
