import * as React from "react";
import { Link, useLoaderData, useNavigate, useSearchParams, type LoaderFunctionArgs } from "react-router";
import {
  Bold,
  CalendarClock,
  Check,
  CircleDashed,
  Code,
  Info,
  Italic,
  Paperclip,
  Send,
  Smartphone,
  Smile,
  Strikethrough,
  Upload,
  X,
} from "lucide-react";
import { MEDIA_LIMITS, mediaKindFromMime } from "@fastpace/shared";
import { api, errorMessage } from "~/lib/api";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import { useEscape, useInterval } from "~/lib/hooks";
import type { Account, Contact, MediaAssetInfo, ScheduledItem, WaContact, WaGroup } from "~/lib/types";
import { displayPhone, formatScheduleTime, previewPhone, scheduleClock } from "~/lib/format";
import { defaultScheduleLocal, zonedTimeToUtc } from "~/lib/datetime";
import { cn, formatBytes, formatNumber, initials, newIdempotencyKey } from "~/lib/utils";
import { Button, StatusBadge, buttonClasses } from "~/components/ui";
import { Button as UiButton } from "~/components/shadcn/button";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/shadcn/popover";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "~/components/shadcn/select";
import { Textarea as UiTextarea } from "~/components/shadcn/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/shadcn/tooltip";
import { LoadError, MediaKindIcon, UsageMeter } from "~/components/app-bits";
import { DEFAULT_REPEAT, computeRepeatDates, type RepeatSettings } from "~/components/repeat-picker";
import { RecipientPanel, type RecipientTab } from "~/components/recipient-panel";
import { SchedulePanel } from "~/components/schedule-panel";
import { useToast } from "~/components/Toast";

export function meta() {
  return [{ title: "New post — PaceSend" }];
}

interface AttachmentState {
  filename: string;
  kind: string;
  size: number;
  mimeType: string;
  previewUrl?: string;
  /** Uploaded media asset (direct messages and group posts). */
  asset?: MediaAssetInfo;
  /** Raw local file (Status text/image/video posts). */
  file?: File;
}

const MAX_BODY = 4096;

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

const EMOJIS = [
  "😀", "😊", "😂", "😍", "😎", "🤝", "👍", "🙏",
  "🔥", "🎉", "✅", "❌", "❤️", "💯", "📦", "🛒",
  "📣", "⏰", "📅", "📍", "📞", "💬", "✨", "🚀",
  "🎁", "💰", "🧾", "🛍️", "☕", "🍽️", "🏠", "🚗",
  "✈️", "🌍", "☀️", "🌙", "⭐", "👋", "🙌", "💡",
];

function statusFontClass(font: number): string {
  return (FONTS.find((f) => f.id === font) ?? FONTS[0]).className;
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
      contactsTotal: contactsRes.total,
      error: null as string | null,
    };
  } catch (err) {
    if (err instanceof ServerApiError) {
      return { accounts: [] as Account[], contacts: [] as Contact[], contactsTotal: 0, error: err.message };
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
  const [contactsTotal, setContactsTotal] = React.useState(() => initialData.contactsTotal ?? initialData.contacts.length);
  const [contactsVersion, setContactsVersion] = React.useState(0);
  const [groups, setGroups] = React.useState<WaGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = React.useState(false);
  const groupsReqRef = React.useRef(0);
  const [selectedGroupJid, setSelectedGroupJid] = React.useState(() => (queryTo.endsWith("@g.us") ? queryTo : ""));
  const [selectedGroupLabel, setSelectedGroupLabel] = React.useState(() => (queryTo.endsWith("@g.us") ? queryName : ""));
  const [loadError, setLoadError] = React.useState<string | null>(() => initialData.error);

  const [accountId, setAccountId] = React.useState(() => {
    const list = initialData.accounts;
    if (queryAccountId && list.some((a) => a.id === queryAccountId)) return queryAccountId;
    return list.find((a) => a.status === "connected")?.id ?? list[0]?.id ?? "";
  });
  const [recipientMode, setRecipientMode] = React.useState<"contact" | "group" | "status" | "manual">(() => {
    if (queryTo.endsWith("@g.us")) return "group";
    if (queryTo) return "manual";
    if (queryContactId && initialData.contacts.some((c) => c.id === queryContactId)) return "contact";
    return initialData.contacts.length === 0 ? "manual" : "contact";
  });
  const [selectedContactId, setSelectedContactId] = React.useState(() => {
    if (queryContactId && initialData.contacts.some((c) => c.id === queryContactId)) return queryContactId;
    return "";
  });
  const [manualPhone, setManualPhone] = React.useState(() => (queryTo && !queryTo.endsWith("@g.us") ? queryTo : ""));
  const [namedRecipient, setNamedRecipient] = React.useState<{ to: string; name: string } | null>(() =>
    queryTo && !queryTo.endsWith("@g.us") && queryName ? { to: queryTo, name: queryName } : null,
  );

  // Status audience state
  const [statusAudience, setStatusAudience] = React.useState<"all" | "selected" | "custom">("all");
  const [statusContacts, setStatusContacts] = React.useState<WaContact[]>([]);
  const [statusContactsLoading, setStatusContactsLoading] = React.useState(false);
  const [statusContactsError, setStatusContactsError] = React.useState<string | null>(null);
  const [statusSelectedContacts, setStatusSelectedContacts] = React.useState<string[]>([]);
  const [statusCustomNumbers, setStatusCustomNumbers] = React.useState("");
  const [statusBgColor, setStatusBgColor] = React.useState(BG_COLORS[1].hex);
  const [statusFont, setStatusFont] = React.useState(0);

  const [text, setText] = React.useState("");
  const [attachment, setAttachment] = React.useState<AttachmentState | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const [emojiOpen, setEmojiOpen] = React.useState(false);

  const [mode, setMode] = React.useState<"later" | "now">("later");
  const [whenLocal, setWhenLocal] = React.useState(() => defaultScheduleLocal(tz));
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
      setContactsTotal(conRes.total);
      setContactsVersion((v) => v + 1);
      setLoadError(null);
      setAccountId((prev) => {
        if (prev) return prev;
        if (queryAccountId && accRes.accounts.some((a) => a.id === queryAccountId)) return queryAccountId;
        return accRes.accounts.find((a) => a.status === "connected")?.id ?? accRes.accounts[0]?.id ?? "";
      });
      if (conRes.contacts.length === 0) {
        setRecipientMode((prev) => (prev === "group" || prev === "status" ? prev : "manual"));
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

  // Load the remaining contact pages in the background so the left panel
  // always lists every saved contact, not just the first page.
  React.useEffect(() => {
    if (contactsTotal <= contacts.length) return;
    let cancelled = false;
    (async () => {
      let offset = contacts.length;
      while (!cancelled && offset < contactsTotal) {
        try {
          const res = await api<{ contacts: Contact[]; total: number }>(`/contacts?limit=200&offset=${offset}`);
          if (cancelled) return;
          if (res.contacts.length === 0) break;
          offset += res.contacts.length;
          setContacts((prev) => {
            const seen = new Set(prev.map((c) => c.id));
            const next = [...prev];
            for (const c of res.contacts) if (!seen.has(c.id)) next.push(c);
            return next;
          });
        } catch {
          break;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactsTotal, contactsVersion]);

  const fetchGroups = React.useCallback(
    async (opts?: { refresh?: boolean; account?: string }) => {
      const targetAccount = opts?.account ?? accountId;
      if (!targetAccount) return;
      const reqId = ++groupsReqRef.current;
      setGroupsLoading(true);
      try {
        const res = await api<{ groups: WaGroup[] }>(
          `/accounts/${encodeURIComponent(targetAccount)}/wa-groups${opts?.refresh ? "?refresh=true" : ""}`,
        );
        if (reqId !== groupsReqRef.current) return;
        setGroups(res.groups ?? []);
      } catch {
        if (reqId !== groupsReqRef.current) return;
        setGroups([]);
      } finally {
        if (reqId === groupsReqRef.current) setGroupsLoading(false);
      }
    },
    [accountId],
  );

  React.useEffect(() => {
    if (recipientMode !== "group" || !accountId) return;
    void fetchGroups();
  }, [recipientMode, accountId, fetchGroups]);

  React.useEffect(() => {
    setStatusSelectedContacts([]);
  }, [accountId]);

  React.useEffect(() => {
    if (statusAudience !== "selected" || !accountId) return;
    let cancelled = false;
    setStatusContactsLoading(true);
    setStatusContactsError(null);
    api<{ contacts: WaContact[] }>(`/accounts/${encodeURIComponent(accountId)}/wa-contacts`)
      .then((res) => {
        if (!cancelled) setStatusContacts(res.contacts ?? []);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusContacts([]);
          setStatusContactsError(errorMessage(err, "Couldn't load WhatsApp contacts for this number."));
        }
      })
      .finally(() => {
        if (!cancelled) setStatusContactsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statusAudience, accountId]);

  // Apply deeper link changes (contacts, groups, “post” links) without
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
      setSelectedGroupLabel(queryName);
      setManualPhone("");
      setNamedRecipient(null);
    } else if (queryTo) {
      setRecipientMode("manual");
      setManualPhone(queryTo);
      setSelectedGroupJid("");
      setSelectedGroupLabel("");
      setNamedRecipient(queryName ? { to: queryTo, name: queryName } : null);
    } else if (queryContactId && contacts.some((c) => c.id === queryContactId)) {
      setRecipientMode("contact");
      setSelectedContactId(queryContactId);
      setManualPhone("");
      setNamedRecipient(null);
    }
  }, [queryKey, queryAccountId, queryContactId, queryName, queryTo, accounts, contacts]);

  useEscape(() => setEmojiOpen(false), emojiOpen);


  // Revoke any local preview URL when leaving the page.
  const attachmentRef = React.useRef(attachment);
  attachmentRef.current = attachment;
  React.useEffect(() => {
    return () => {
      if (attachmentRef.current?.previewUrl) URL.revokeObjectURL(attachmentRef.current.previewUrl);
    };
  }, []);

  const selectedAccount = React.useMemo(() => accounts?.find((a) => a.id === accountId) ?? null, [accounts, accountId]);
  const selectedContact = React.useMemo(
    () => contacts?.find((c) => c.id === selectedContactId) ?? null,
    [contacts, selectedContactId],
  );
  const selectedGroup = React.useMemo(
    () => groups.find((g) => g.id === selectedGroupJid) ?? null,
    [groups, selectedGroupJid],
  );
  const accountConnected = selectedAccount?.status === "connected";
  const isStatusTarget = recipientMode === "status";
  const isGroupRecipient = recipientMode === "group";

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
    selectedGroupJid,
    text,
    attachment?.asset?.id ?? attachment?.file?.name ?? null,
    mode,
    mode === "later" ? whenLocal : "",
    mode === "later" ? JSON.stringify(repeat) : "",
    isStatusTarget ? JSON.stringify([statusAudience, statusSelectedContacts, statusCustomNumbers]) : "",
  ]);
  React.useEffect(() => {
    setIdempotencyKey(newIdempotencyKey());
  }, [signature]);

  const whenUtc = React.useMemo(() => (whenLocal ? zonedTimeToUtc(whenLocal, tz) : null), [whenLocal, tz]);
  const whenInFuture = !!whenUtc && whenUtc.getTime() > Date.now() + 5_000;

  const messagesLimit = me.plan.limits.maxMessagesPerMonth;
  const pendingLimit = me.plan.limits.maxPendingScheduled === undefined ? 25 : me.plan.limits.maxPendingScheduled;
  const remainingMessages =
    messagesLimit == null ? null : Math.max(0, messagesLimit - me.usage.messagesSent - me.usage.pendingScheduled);
  const queueFull = pendingLimit != null && me.usage.pendingScheduled >= pendingLimit;
  const outOfQuota = remainingMessages != null && remainingMessages <= 0;
  const groupLimit = me.plan.limits.maxGroupPostsPerMonth ?? null;
  const groupPostsUsed = me.usage.groupPostsThisMonth;
  const groupBlocked = groupLimit != null && groupPostsUsed >= groupLimit;
  const statusLimit = me.plan.limits.maxStatusPostsPerMonth ?? null;
  const statusUsed = me.usage.statusPostsThisMonth;
  const statusBlocked = statusLimit != null && statusUsed >= statusLimit;
  const quotaBlocked = isStatusTarget
    ? statusBlocked
    : isGroupRecipient
      ? groupBlocked
      : queueFull || outOfQuota;

  function revokeAttachmentUrl(next?: AttachmentState | null) {
    if (attachment?.previewUrl && attachment.previewUrl !== next?.previewUrl) {
      URL.revokeObjectURL(attachment.previewUrl);
    }
  }

  function applyAttachment(next: AttachmentState | null) {
    revokeAttachmentUrl(next);
    setAttachment(next);
  }

  function removeAttachment() {
    applyAttachment(null);
    setUploadError(null);
  }

  async function uploadMediaFile(file: File, kind: string, previewUrl?: string): Promise<MediaAssetInfo | null> {
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", kind);
      const res = await api<{ asset: MediaAssetInfo }>("/media", { method: "POST", body: form });
      return res.asset;
    } catch (err) {
      setUploadError(errorMessage(err, "Upload failed. Try choosing the file again."));
      return null;
    }
  }

  async function promoteLocalAttachmentToMedia(state: AttachmentState) {
    if (!state.file) return;
    setUploading(true);
    setUploadError(null);
    const asset = await uploadMediaFile(state.file, state.kind, state.previewUrl);
    setUploading(false);
    if (asset) {
      setAttachment((prev) =>
        prev && prev.file === state.file
          ? {
              filename: state.filename,
              kind: state.kind,
              size: state.size,
              mimeType: state.mimeType,
              previewUrl: state.previewUrl,
              asset,
            }
          : prev,
      );
    } else if (attachmentRef.current?.file === state.file) {
      setAttachment(null);
      if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    }
  }

  async function handleFile(file: File | null | undefined) {
    setUploadError(null);
    if (!file) return;
    if (attachment) {
      setUploadError("Only one attachment is allowed per post. Remove the current file first.");
      return;
    }
    const kind = mediaKindFromMime(file.type || "");
    if (isStatusTarget && kind !== "image" && kind !== "video") {
      setUploadError("Status posts can include one image or video, or text on its own.");
      return;
    }
    const max = MEDIA_LIMITS[kind] ?? MEDIA_LIMITS.document;
    if (file.size <= 0) {
      setUploadError("That file is empty. Choose another one.");
      return;
    }
    if (file.size > max) {
      setUploadError(`That ${kind} is too large (${formatBytes(file.size)}). The limit is ${formatBytes(max)}.`);
      return;
    }
    const previewUrl =
      (kind === "image" || kind === "video") && file.type.startsWith(`${kind}/`)
        ? URL.createObjectURL(file)
        : undefined;

    if (isStatusTarget) {
      setAttachment({
        filename: file.name,
        kind,
        size: file.size,
        mimeType: file.type,
        previewUrl,
        file,
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploading(true);
    const asset = await uploadMediaFile(file, kind, previewUrl);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (asset) {
      setAttachment({
        filename: asset.filename || file.name,
        kind: asset.kind || kind,
        size: asset.size || file.size,
        mimeType: asset.mimeType || file.type,
        previewUrl,
        asset,
      });
    } else if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
  }

  function handleSelectTab(tab: RecipientTab) {
    if (tab === "groups") {
      if (attachment?.file) void promoteLocalAttachmentToMedia(attachment);
      setRecipientMode("group");
      return;
    }
    if (tab === "contacts") {
      if (attachment?.file) void promoteLocalAttachmentToMedia(attachment);
      setRecipientMode("contact");
      return;
    }
    // Status posts take a fresh local image/video instead of an uploaded asset.
    if (attachment && !attachment.file) {
      removeAttachment();
      toast.info("Your attachment was removed — choose the file again to add it to a Status.");
    }
    setRecipientMode("status");
  }

  function handleSelectContact(contact: Contact) {
    if (attachment?.file) void promoteLocalAttachmentToMedia(attachment);
    setRecipientMode("contact");
    setSelectedContactId(contact.id);
    setNamedRecipient(null);
    setManualPhone("");
  }

  function handleSelectGroup(group: WaGroup) {
    if (attachment?.file) void promoteLocalAttachmentToMedia(attachment);
    setRecipientMode("group");
    setSelectedGroupJid(group.id);
    setSelectedGroupLabel(group.subject || "");
  }

  function handleUseManual() {
    if (attachment?.file) void promoteLocalAttachmentToMedia(attachment);
    setRecipientMode("manual");
    setSelectedContactId("");
    setSelectedGroupJid("");
  }

  // ---------------------------------------------------------------- Composer

  function applyWrap(prefix: string, suffix: string, placeholder: string) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const selected = text.slice(start, end) || placeholder;
    const next = `${text.slice(0, start)}${prefix}${selected}${suffix}${text.slice(end)}`;
    if (next.length > MAX_BODY) {
      setFormError(`Posts are limited to ${formatNumber(MAX_BODY)} characters.`);
      return;
    }
    setFormError(null);
    setText(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const from = start + prefix.length;
      el.setSelectionRange(from, from + selected.length);
    });
  }

  function insertAtCursor(snippet: string) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${snippet}${text.slice(end)}`;
    if (next.length > MAX_BODY) {
      setFormError(`Posts are limited to ${formatNumber(MAX_BODY)} characters.`);
      return;
    }
    setFormError(null);
    setText(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function toggleStatusContact(id: string) {
    setStatusSelectedContacts((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function buildStatusAudience(): { recipients?: string[]; error?: string } {
    if (statusAudience === "all") return {};
    if (statusAudience === "selected") {
      if (statusSelectedContacts.length === 0) {
        return { error: "Pick at least one contact, or switch the audience back to all contacts." };
      }
      return { recipients: statusSelectedContacts };
    }
    let custom: string[];
    try {
      custom = parseCustomNumbers(statusCustomNumbers);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Invalid phone number." };
    }
    if (custom.length === 0) {
      return { error: "Add at least one phone number, or switch the audience back to all contacts." };
    }
    return { recipients: custom };
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!selectedAccount) {
      setFormError("Choose which WhatsApp number to send from.");
      return;
    }

    if (isStatusTarget) {
      if (statusBlocked) {
        setFormError(
          statusLimit === 0
            ? `Your ${me.plan.name} plan doesn't include Status posts. Upgrade to post Status updates.`
            : `You've reached this month's Status post limit on the ${me.plan.name} plan.`,
        );
        return;
      }
      const file = attachment?.file;
      if (!file && !text.trim()) {
        setFormError("Write a status update or attach a photo or video.");
        return;
      }
      if (mode === "now" && !accountConnected) {
        setFormError(
          "Send now needs a connected WhatsApp number. Reconnect your number, or schedule it for later so it sends once you're back online.",
        );
        return;
      }
      let scheduledDates: Date[];
      if (mode === "now") {
        scheduledDates = [new Date(Date.now() + 1000)];
      } else {
        if (!whenLocal || !whenUtc) {
          setFormError("Pick a date and time to schedule this status.");
          return;
        }
        if (!whenInFuture) {
          setFormError("That time has already passed. Choose a time a little further in the future.");
          return;
        }
        scheduledDates = computeRepeatDates(whenUtc, repeat, undefined, tz);
      }
      const audienceResult = buildStatusAudience();
      if (audienceResult.error) {
        setFormError(audienceResult.error);
        return;
      }
      const recipients = audienceResult.recipients;

      setSubmitting(true);
      try {
        for (const dt of scheduledDates) {
          const endpoint = `/accounts/${encodeURIComponent(selectedAccount.id)}/status${mode === "later" ? "/schedule" : ""}`;
          if (file) {
            const form = new FormData();
            form.set("file", file);
            if (text.trim()) form.set("caption", text.trim());
            if (mode === "later") form.set("scheduledFor", dt.toISOString());
            if (recipients) form.set("recipients", JSON.stringify(recipients));
            await api(endpoint, { method: "POST", body: form });
          } else {
            const body: Record<string, unknown> = {
              text: text.trim(),
              backgroundColor: statusBgColor,
              font: statusFont,
              ...(recipients ? { recipients } : {}),
            };
            if (mode === "later") body.scheduledFor = dt.toISOString();
            await api(endpoint, { method: "POST", body });
          }
        }
        try {
          await refresh();
        } catch {
          // Quota refresh is best-effort.
        }
        if (mode === "now") {
          toast.success("WhatsApp status posted.");
        } else if (scheduledDates.length > 1) {
          toast.success(`Scheduled ${scheduledDates.length} repeating statuses.`);
        } else {
          toast.success("WhatsApp status scheduled.");
        }
        navigate("/app/status");
      } catch (err) {
        setFormError(errorMessage(err, "Couldn't post your WhatsApp status."));
        setSubmitting(false);
      }
      return;
    }

    let to: string;
    if (recipientMode === "contact") {
      if (!selectedContact) {
        setFormError("Choose a contact, or enter a phone number manually.");
        return;
      }
      if (selectedContact.optedOut) {
        setFormError(
          "This contact has opted out of WhatsApp messages. Pick someone else, or resubscribe them from Contacts if they asked.",
        );
        return;
      }
      to = selectedContact.phone;
    } else if (recipientMode === "group") {
      if (!selectedGroupJid) {
        setFormError("Choose a WhatsApp group to post to.");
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
    if (!text.trim() && !attachment?.asset) {
      setFormError(
        attachment && !attachment.asset
          ? "Wait for the attachment to finish uploading before continuing."
          : "Write a post or attach a file before continuing.",
      );
      return;
    }
    if (attachment && !attachment.asset) {
      setFormError("Wait for the attachment to finish uploading before continuing.");
      return;
    }
    if (mode === "now" && !accountConnected) {
      setFormError(
        "Send now needs a connected WhatsApp number. Reconnect your number, or schedule it for later so it sends once you're back online.",
      );
      return;
    }
    let scheduledFor: string;
    if (mode === "now") {
      scheduledFor = new Date(Date.now() + 1000).toISOString();
    } else {
      if (!whenLocal || !whenUtc) {
        setFormError("Pick a date and time to schedule this post.");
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
        mode === "later" && whenUtc ? computeRepeatDates(whenUtc, repeat, undefined, tz) : [new Date(scheduledFor)];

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
            mediaAssetId: attachment?.asset?.id,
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
          const started = await api<{ scheduled: ScheduledItem }>(`/scheduled/${scheduled.id}/send-now`, {
            method: "POST",
          });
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
        toast.info(`Post queued. ${immediateNote}`);
      } else if (mode === "now") {
        toast.success("Sending now — watch your messages for delivery.");
      } else if (targetDates.length > 1) {
        toast.success(
          `Scheduled ${targetDates.length} repeating ${isGroupRecipient ? "group posts" : "messages"} starting ${formatScheduleTime(scheduled.scheduledFor, tz)}.`,
        );
      } else {
        toast.success(`Scheduled for ${formatScheduleTime(scheduled.scheduledFor, tz)}.`);
        if (deduplicated) toast.info("We noticed this was a duplicate click, so only one copy was scheduled.");
      }
      navigate(`/app/queue?tab=all&highlight=${scheduled.id}`);
    } catch (err) {
      setFormError(errorMessage(err, "We couldn't schedule this post. Please try again."));
      setSubmitting(false);
    }
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => void refreshData()} />;
  }

  if (accounts.length === 0) {
    return (
      <div className="flex min-h-full flex-1 items-center justify-center px-6 py-16">
        <div className="max-w-md text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-white/[0.06] text-ink-soft">
            <Smartphone className="size-5" />
          </span>
          <h1 className="mt-4 font-display text-[24px] font-semibold tracking-[-0.025em] text-white">
            Connect a WhatsApp number first
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-mute">
            Link your business number by scanning a QR code with WhatsApp on your phone. It takes about a minute, and
            then you can create your first post.
          </p>
          <Link to="/app/accounts" className={buttonClasses({ variant: "primary", size: "md", className: "mt-5" })}>
            Connect a number
          </Link>
        </div>
      </div>
    );
  }

  const recipientLabel =
    recipientMode === "status"
      ? "My Status"
      : recipientMode === "contact"
        ? selectedContact
          ? `${selectedContact.name ? `${selectedContact.name} · ` : ""}${displayPhone(selectedContact.phone)}`
          : ""
        : recipientMode === "group"
          ? selectedGroup?.subject || selectedGroupLabel || "WhatsApp group"
          : namedRecipient
            ? `${namedRecipient.name} · ${displayPhone(namedRecipient.to)}`
            : normalizedManual
              ? displayPhone(normalizedManual)
              : manualPhone.trim();
  const previewTime =
    mode === "now" ? "Sending now" : whenUtc && whenInFuture ? formatScheduleTime(whenUtc.toISOString(), tz) : "Pick a time";
  const statusAudienceSummary =
    statusAudience === "all"
      ? "All contacts"
      : statusAudience === "selected"
        ? `${statusSelectedContacts.length} selected`
        : "Selected numbers";
  const composerTitle = isStatusTarget
    ? "Create a status update"
    : isGroupRecipient
      ? "Write a group post"
      : "Write your post";
  const composerDescription = isStatusTarget
    ? "Share text, a photo, or a video to your Status. It disappears after 24 hours."
    : isGroupRecipient
      ? "Write your post and attach an optional photo or file."
      : "Text plus an optional photo or file — like a receipt or menu.";
  const placeholder = isStatusTarget
    ? "Share an update — a new arrival, today's hours, or a quick thank you…"
    : isGroupRecipient
      ? "Write something for the group…"
      : "Hi Ada, your order is ready for pickup. We close at 6 PM today.";
  const submitLabel = mode === "now"
    ? "Send now"
    : isStatusTarget
      ? "Schedule status"
      : isGroupRecipient
        ? "Schedule group post"
        : "Schedule message";
  const pendingLabel = mode === "now" ? "Starting…" : "Scheduling…";
  const charPct = Math.min(1, text.length / MAX_BODY);
  const charRingClass = charPct >= 0.98 ? "text-danger" : charPct >= 0.85 ? "text-warn" : "text-white/70";
  const submitDisabled = uploading || quotaBlocked || (mode === "later" && (!whenUtc || !whenInFuture)) || submitting;
  const quotaTitle = isStatusTarget
    ? statusLimit === 0
      ? "Status posts aren't included in your plan"
      : "You've reached this month's Status post limit"
    : isGroupRecipient
      ? groupLimit === 0
        ? "Group posts aren't included in your plan"
        : "You've reached this month's group post limit"
      : outOfQuota
        ? "You've reached this month's message limit"
        : "You've scheduled the maximum messages";
  const quotaBody = isStatusTarget
    ? statusLimit === 0
      ? `Your ${me.plan.name} plan doesn't include Status posts. Upgrade to post Status updates.`
      : `Your ${me.plan.name} plan includes ${formatNumber(statusLimit ?? 0)} Status posts a month, and you've used ${formatNumber(statusUsed)}. Upgrade or wait until next month.`
    : isGroupRecipient
      ? groupLimit === 0
        ? `Your ${me.plan.name} plan doesn't include group posts. Upgrade to post in groups.`
        : `Your ${me.plan.name} plan includes ${formatNumber(groupLimit ?? 0)} group posts a month, and you've used ${formatNumber(groupPostsUsed)}. Upgrade or wait until next month.`
      : outOfQuota
        ? `Your ${me.plan.name} plan includes ${formatNumber(messagesLimit ?? 0)} messages a month, and ${formatNumber(me.usage.pendingScheduled)} are already queued. Upgrade or wait for messages to send.`
        : `Your ${me.plan.name} plan allows ${formatNumber(pendingLimit ?? 0)} queued messages at a time. Wait for a few to send, or upgrade to schedule more at once.`;

  return (
    <div className="flex min-h-full w-full flex-1 flex-col bg-paper lg:h-full lg:min-h-0 lg:flex-row">
      {/* Section 1 — recipients */}
      <section
        aria-label="Recipients"
        className="flex min-h-0 w-full shrink-0 flex-col border-b border-line-soft bg-paper-deep lg:h-full lg:w-[330px] lg:border-b-0 lg:border-r xl:w-[350px]"
      >
        <RecipientPanel
          target={recipientMode}
          onSelectTab={handleSelectTab}
          contacts={contacts}
          selectedContactId={selectedContactId}
          onSelectContact={handleSelectContact}
          country={country}
          manualPhone={manualPhone}
          onManualPhoneChange={(value) => {
            setManualPhone(value);
            setNamedRecipient(null);
          }}
          onUseManual={handleUseManual}
          namedRecipient={namedRecipient}
          onClearNamed={() => {
            setNamedRecipient(null);
            setManualPhone("");
          }}
          groups={groups}
          groupsLoading={groupsLoading}
          onRefreshGroups={() => void fetchGroups({ refresh: true })}
          selectedGroupJid={selectedGroupJid}
          selectedGroupLabel={selectedGroupLabel}
          onSelectGroup={handleSelectGroup}
          accountLabel={selectedAccount?.label}
          statusAudience={statusAudience}
          onStatusAudienceChange={setStatusAudience}
          statusContacts={statusContacts}
          statusContactsLoading={statusContactsLoading}
          statusContactsError={statusContactsError}
          statusSelectedContacts={statusSelectedContacts}
          onToggleStatusContact={toggleStatusContact}
          statusCustomNumbers={statusCustomNumbers}
          onStatusCustomNumbersChange={setStatusCustomNumbers}
        />
      </section>

      {/* Section 2 — composer */}
      <section aria-label="Composer" className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-full">
        {/* Sender bar */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <label htmlFor="account" className="whitespace-nowrap text-[12.5px] font-medium text-ink-mute">
              {isStatusTarget ? "Post from" : "Send from"}
            </label>
            <UiSelect value={accountId} onValueChange={setAccountId}>
              <UiSelectTrigger id="account" className="h-9 min-w-[190px] max-w-[320px] text-[13px]">
                <UiSelectValue placeholder="Choose a number" />
              </UiSelectTrigger>
              <UiSelectContent>
                {accounts.map((a) => (
                  <UiSelectItem key={a.id} value={a.id}>
                    {a.label}
                    {a.phone ? ` · ${displayPhone(a.phone)}` : ""} ·{" "}
                    {a.status === "connected" ? "Connected" : a.status.replace(/_/g, " ")}
                  </UiSelectItem>
                ))}
              </UiSelectContent>
            </UiSelect>
            {selectedAccount ? <StatusBadge status={selectedAccount.status} kind="account" /> : null}
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 text-[12px] text-ink-mute">
            {isStatusTarget ? <CircleDashed className="size-3.5 shrink-0" /> : <Send className="size-3.5 shrink-0" />}
            <span className="truncate">
              {isStatusTarget
                ? `Status · ${statusAudienceSummary}`
                : recipientLabel
                  ? `To ${recipientLabel}`
                  : isGroupRecipient
                    ? "Pick a group on the left"
                    : "Pick a recipient on the left"}
            </span>
          </div>
        </div>

        {quotaBlocked ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-warn/20 bg-warn-soft px-5 py-2.5 text-[12.5px] leading-relaxed text-warn sm:px-6">
            <span>
              <span className="font-semibold">{quotaTitle}.</span> {quotaBody}
            </span>
            <Link
              to="/app/billing"
              className="shrink-0 rounded-full border border-warn/25 px-3 py-1 text-[12px] font-semibold text-warn transition hover:bg-warn/10"
            >
              View plans
            </Link>
          </div>
        ) : null}

        {!accountConnected && selectedAccount ? (
          <div className="flex shrink-0 items-start gap-2.5 border-b border-warn/15 bg-warn-soft/60 px-5 py-2.5 text-[12.5px] leading-relaxed text-warn sm:px-6">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              This number isn&apos;t connected right now. You can still schedule this post — it will pause safely and
              send once you{" "}
              <Link to={`/app/accounts/${selectedAccount.id}`} className="font-semibold underline underline-offset-2">
                reconnect it
              </Link>
              .
            </span>
          </div>
        ) : null}

        {/* Scrollable workspace */}
        <div className="min-h-0 flex-1 lg:overflow-y-auto">
          <div className="grid min-w-0 xl:grid-cols-[minmax(0,1fr)_310px]">
            {/* Editor column */}
            <div className="min-w-0">
              <div className="px-5 py-5 sm:px-6">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-white">
                      {composerTitle}
                    </h2>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-mute">{composerDescription}</p>
                  </div>
                  <span className="hidden shrink-0 rounded-full border border-white/[0.08] px-3 py-1 text-[11.5px] font-medium text-ink-mute sm:inline-flex">
                    {isStatusTarget ? "Status · 24 hours" : isGroupRecipient ? "Group post" : "Direct message"}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  className="sr-only"
                  onChange={(e) => void handleFile(e.target.files?.[0])}
                  accept={
                    isStatusTarget
                      ? "image/*,video/*"
                      : "image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                  }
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
                  className={cn("transition", dragging && "rounded-xl ring-1 ring-inset ring-white/25")}
                >
                  {attachment || uploading ? (
                    <div className="mb-2 border-b border-line-soft pb-3">
                      {attachment ? (
                        <div className="flex items-center gap-3">
                          {attachment.previewUrl && attachment.kind === "image" ? (
                            <img
                              src={attachment.previewUrl}
                              alt={attachment.filename}
                              className="size-12 shrink-0 rounded-lg object-cover"
                            />
                          ) : attachment.previewUrl && attachment.kind === "video" ? (
                            <video
                              src={attachment.previewUrl}
                              className="size-12 shrink-0 rounded-lg object-cover"
                              muted
                              playsInline
                              preload="metadata"
                            />
                          ) : (
                            <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-ink-soft">
                              <MediaKindIcon kind={attachment.kind} className="size-5" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13.5px] font-semibold text-ink">{attachment.filename}</div>
                            <div className="mt-0.5 text-[12px] text-ink-mute">
                              {formatBytes(attachment.size)}
                              {uploading ? " · Uploading…" : ""}
                            </div>
                          </div>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={removeAttachment}
                            disabled={uploading}
                            aria-label="Remove attachment"
                            className="rounded-full text-ink-mute"
                          >
                            <X className="size-4" />
                          </UiButton>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5 py-1 text-[13px] text-ink-mute">
                          <span className="size-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                          Uploading…
                        </div>
                      )}
                    </div>
                  ) : null}

                  <UiTextarea
                    ref={textareaRef}
                    aria-label={isStatusTarget ? "Status text" : "Post text"}
                    placeholder={placeholder}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onPaste={(e) => {
                      const pastedFile = e.clipboardData?.files?.[0];
                      if (pastedFile) {
                        e.preventDefault();
                        void handleFile(pastedFile);
                      }
                    }}
                    maxLength={MAX_BODY}
                    rows={7}
                    className="block min-h-[176px] w-full resize-none border-0 bg-transparent py-2 text-[15.5px] leading-relaxed text-ink shadow-none placeholder:text-ink-mute/70 focus-visible:ring-0"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2.5">
                    <div className="flex items-center gap-0.5">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading || !!attachment}
                            aria-label="Attach a file"
                            className="rounded-full text-ink-mute"
                          >
                            {uploading ? (
                              <span className="size-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                            ) : (
                              <Paperclip className="size-[18px]" />
                            )}
                          </UiButton>
                        </TooltipTrigger>
                        <TooltipContent>
                          {isStatusTarget ? "Attach an image or video" : "Attach a photo or file"}
                        </TooltipContent>
                      </Tooltip>

                      <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                        <PopoverTrigger asChild>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Insert emoji"
                            className="rounded-full text-ink-mute data-[state=open]:bg-white/[0.12] data-[state=open]:text-white"
                          >
                            <Smile className="size-[18px]" />
                          </UiButton>
                        </PopoverTrigger>
                        <PopoverContent align="start" side="top" className="w-[264px] p-2">
                          <div className="grid max-h-[200px] grid-cols-8 gap-0.5 overflow-y-auto">
                            {EMOJIS.map((emoji) => (
                              <UiButton
                                key={emoji}
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => insertAtCursor(emoji)}
                                aria-label={`Insert ${emoji}`}
                                className="size-8 rounded-lg p-0 text-[18px]"
                              >
                                {emoji}
                              </UiButton>
                            ))}
                          </div>
                        </PopoverContent>
                      </Popover>

                      <span className="mx-1 h-5 w-px bg-white/[0.08]" aria-hidden="true" />

                      <Tooltip>
                        <TooltipTrigger asChild>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => applyWrap("*", "*", "bold text")}
                            aria-label="Bold (*text*)"
                            className="rounded-full text-ink-mute"
                          >
                            <Bold className="size-[17px]" />
                          </UiButton>
                        </TooltipTrigger>
                        <TooltipContent>Bold — *text*</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => applyWrap("_", "_", "italic text")}
                            aria-label="Italic (_text_)"
                            className="rounded-full text-ink-mute"
                          >
                            <Italic className="size-[17px]" />
                          </UiButton>
                        </TooltipTrigger>
                        <TooltipContent>Italic — _text_</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => applyWrap("~", "~", "strikethrough")}
                            aria-label="Strikethrough (~text~)"
                            className="rounded-full text-ink-mute"
                          >
                            <Strikethrough className="size-[17px]" />
                          </UiButton>
                        </TooltipTrigger>
                        <TooltipContent>Strikethrough — ~text~</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <UiButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => applyWrap("```", "```", "monospace")}
                            aria-label="Monospace (```text```)"
                            className="rounded-full text-ink-mute"
                          >
                            <Code className="size-[17px]" />
                          </UiButton>
                        </TooltipTrigger>
                        <TooltipContent>Monospace — ```text```</TooltipContent>
                      </Tooltip>
                    </div>

                    <div className="flex items-center gap-2.5 pr-1">
                      <div className="relative" title="Characters used">
                        <svg viewBox="0 0 36 36" className="size-7 -rotate-90" aria-hidden="true">
                          <circle cx="18" cy="18" r="15" fill="none" strokeWidth="3.5" className="stroke-white/10" />
                          <circle
                            cx="18"
                            cy="18"
                            r="15"
                            fill="none"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeDasharray={`${charPct * 94.25} 94.25`}
                            className={cn("stroke-current transition-colors", charRingClass)}
                          />
                        </svg>
                      </div>
                      <span
                        className={cn(
                          "font-mono text-[12px] tabular",
                          charPct >= 0.98 ? "text-danger" : charPct >= 0.85 ? "text-warn" : "text-ink-mute",
                        )}
                      >
                        {formatNumber(text.length)} / {formatNumber(MAX_BODY)}
                      </span>
                    </div>
                  </div>
                </div>

                {uploadError ? (
                  <p className="mt-2 flex items-start gap-1.5 text-[13px] font-medium text-danger" role="alert">
                    <Info className="mt-0.5 size-3.5 shrink-0" /> {uploadError}
                  </p>
                ) : null}

                {isStatusTarget && !attachment?.file ? (
                  <div className="mt-4 space-y-3 border-t border-line-soft pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-ink-mute">Background</span>
                      <div className="flex items-center gap-1.5" role="group" aria-label="Status background colour">
                        {BG_COLORS.map((color) => {
                          const active = statusBgColor === color.hex;
                          return (
                            <UiButton
                              key={color.hex}
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => setStatusBgColor(color.hex)}
                              aria-label={`${color.label} background`}
                              aria-pressed={active}
                              title={color.label}
                              className={cn(
                                "size-7 rounded-full border-2 p-0",
                                active ? "scale-110 border-white" : "border-white/10 hover:border-white/30",
                              )}
                              style={{ backgroundColor: color.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-ink-mute">Font</span>
                      <div className="flex flex-wrap gap-1" role="group" aria-label="Status font">
                        {FONTS.map((font) => {
                          const active = statusFont === font.id;
                          return (
                            <UiButton
                              key={font.id}
                              type="button"
                              variant={active ? "default" : "secondary"}
                              size="sm"
                              onClick={() => setStatusFont(font.id)}
                              aria-pressed={active}
                              className={cn("h-7 rounded-full px-3 text-[12px]", font.className)}
                            >
                              {font.label}
                            </UiButton>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-col gap-1 text-[11.5px] leading-relaxed text-ink-mute sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    {isStatusTarget
                      ? "One image or video up to 16 MB, or text on its own."
                      : "Image up to 5 MB · video or audio up to 16 MB · document up to 20 MB. One attachment per post."}
                  </span>
                  <span className="hidden sm:inline">
                    Formatting: <code className="font-mono">*bold*</code> <code className="font-mono">_italic_</code>{" "}
                    <code className="font-mono">~strike~</code> <code className="font-mono">```mono```</code>
                  </span>
                </div>
              </div>

              {/* Schedule */}
              <div className="border-t border-line-soft px-5 py-5 sm:px-6">
                <SchedulePanel
                  mode={mode}
                  onModeChange={setMode}
                  accountConnected={accountConnected}
                  accountLabel={selectedAccount?.label}
                  timeZone={tz}
                  currentLocalTime={currentLocalTime}
                  whenLocal={whenLocal}
                  onWhenLocalChange={setWhenLocal}
                  repeat={repeat}
                  onRepeatChange={setRepeat}
                  targetKind={isStatusTarget ? "status" : isGroupRecipient ? "group" : "message"}
                />
              </div>

              {formError ? (
                <div
                  className="flex items-start gap-2.5 border-t border-danger/20 bg-danger-soft px-5 py-3 text-[13px] font-medium text-danger sm:px-6"
                  role="alert"
                >
                  <Info className="mt-0.5 size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              ) : null}
            </div>

            {/* Preview + allowance rail */}
            <aside className="min-w-0 border-t border-line-soft px-5 py-5 sm:px-6 xl:border-l xl:border-t-0">
              <MessagePreview
                account={selectedAccount}
                text={text}
                attachment={attachment}
                recipient={recipientLabel}
                timeLabel={previewTime}
                status={
                  isStatusTarget
                    ? {
                        bgColor: statusBgColor,
                        fontClass: statusFontClass(statusFont),
                        audience: statusAudienceSummary,
                      }
                    : undefined
                }
                compact
              />

              <div className="mt-5 border-t border-line-soft pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-ink">Your sending allowance</h3>
                  <Link to="/app/billing" className="text-[12px] font-semibold text-brand-bright hover:underline">
                    {me.plan.name} plan
                  </Link>
                </div>
                {isStatusTarget ? (
                  <>
                    <UsageMeter used={statusUsed} limit={statusLimit} className="mt-2.5" />
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-mute">
                      {statusLimit == null
                        ? `Unlimited Status posts on your ${me.plan.name} plan.`
                        : statusLimit === 0
                          ? `Status posts aren't included in your ${me.plan.name} plan.`
                          : `${formatNumber(statusLimit)} Status post${statusLimit === 1 ? "" : "s"} included this month; ${formatNumber(Math.max(0, statusLimit - statusUsed))} left.`}
                    </p>
                  </>
                ) : isGroupRecipient ? (
                  <>
                    <UsageMeter used={groupPostsUsed} limit={groupLimit} className="mt-2.5" />
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-mute">
                      {groupLimit == null
                        ? `Unlimited group posts on your ${me.plan.name} plan.`
                        : `${formatNumber(groupLimit)} group post${groupLimit === 1 ? "" : "s"} included this month; ${formatNumber(Math.max(0, groupLimit - groupPostsUsed))} left.`}
                    </p>
                  </>
                ) : (
                  <>
                    <UsageMeter
                      used={me.usage.messagesSent + me.usage.pendingScheduled}
                      limit={messagesLimit}
                      className="mt-2.5"
                    />
                    <p className="mt-2 text-[12.5px] leading-relaxed text-ink-mute">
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
              </div>

              <div className="mt-4 flex items-start gap-2 border-t border-line-soft pt-3.5 text-[12px] leading-relaxed text-ink-mute">
                <Upload className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  <span className="font-semibold text-ink-soft">Number safety:</span> messages from each number go out
                  one at a time with a {selectedAccount?.pacingSeconds ?? 3}-second gap. If your phone goes offline, the
                  queue pauses until you reconnect.
                </span>
              </div>
            </aside>
          </div>
        </div>

        {/* Action bar */}
        <div className="sticky bottom-0 z-20 shrink-0 border-t border-line-soft bg-paper-deep/95 px-5 py-3.5 backdrop-blur-xl sm:px-6 lg:static lg:bg-paper-deep">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center justify-between gap-3 sm:justify-start">
              <Link to="/app/queue" className={buttonClasses({ variant: "ghost", size: "md" })}>
                Cancel
              </Link>
              <span className="min-w-0 truncate text-[12.5px] text-ink-mute">
                {mode === "now" ? "Sends from " : "Will be sent from "}
                {selectedAccount?.label ?? "your number"}
                {mode === "later" && whenUtc && whenInFuture
                  ? ` · ${formatScheduleTime(whenUtc.toISOString(), tz)}`
                  : ""}
              </span>
            </div>
            <Button
              type="submit"
              size="lg"
              loading={submitting}
              disabled={submitDisabled}
              className="w-full sm:w-auto sm:min-w-[200px]"
            >
              {!submitting ? mode === "now" ? <Send className="size-4" /> : <CalendarClock className="size-4" /> : null}
              {submitting ? pendingLabel : submitLabel}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ Preview */

function renderWhatsAppFormatting(input: string): React.ReactNode[] {
  const pattern = /```([\s\S]+?)```|\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(input))) {
    if (match.index > lastIndex) nodes.push(input.slice(lastIndex, match.index));
    if (match[1] != null) {
      nodes.push(
        <code key={key++} className="rounded bg-black/25 px-1 py-0.5 font-mono text-[0.92em]">
          {match[1]}
        </code>,
      );
    } else if (match[2] != null) {
      nodes.push(<strong key={key++}>{match[2]}</strong>);
    } else if (match[3] != null) {
      nodes.push(<em key={key++}>{match[3]}</em>);
    } else if (match[4] != null) {
      nodes.push(<s key={key++}>{match[4]}</s>);
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < input.length) nodes.push(input.slice(lastIndex));
  return nodes;
}

function FormattedText({ text }: { text: string }) {
  return <>{renderWhatsAppFormatting(text)}</>;
}

function AttachmentPreview({ attachment, className }: { attachment: AttachmentState; className?: string }) {
  if (attachment.previewUrl && attachment.kind === "image") {
    return <img src={attachment.previewUrl} alt={attachment.filename} className={className} />;
  }
  if (attachment.previewUrl && attachment.kind === "video") {
    return <video src={attachment.previewUrl} className={className} muted playsInline controls preload="metadata" />;
  }
  return (
    <div className={cn("flex items-center gap-2 rounded-lg bg-black/25 px-2.5 py-2", className)}>
      <MediaKindIcon kind={attachment.kind} className="size-5 shrink-0 text-white" />
      <div className="min-w-0">
        <div className="truncate text-[13px] font-semibold text-white">{attachment.filename}</div>
        <div className="text-[11.5px] text-ink-mute">{formatBytes(attachment.size)}</div>
      </div>
    </div>
  );
}

function MessagePreview({
  account,
  text,
  attachment,
  recipient,
  timeLabel,
  status,
  compact = false,
}: {
  account: Account | null | undefined;
  text: string;
  attachment: AttachmentState | null;
  recipient: string;
  timeLabel: string;
  status?: { bgColor: string; fontClass: string; audience: string };
  compact?: boolean;
}) {
  const accountName = account?.label || "Your business";
  const hasContent = Boolean(text.trim() || attachment);

  if (status) {
    return (
      <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#141414] shadow-card">
        <div className="flex items-center gap-2.5 bg-[#1e1e1e] px-4 py-3 text-white">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10">
            <CircleDashed className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14.5px] font-semibold">{accountName}</div>
            <div className="truncate text-[12px] text-ink-mute">WhatsApp Status · 24 hours</div>
          </div>
          <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-mute">
            Preview
          </span>
        </div>
        <div className="bg-[#171717] p-3">
          <div
            className="relative flex min-h-[330px] flex-col justify-between overflow-hidden rounded-xl p-4"
            style={{ backgroundColor: attachment ? "#0e0e0e" : status.bgColor }}
          >
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-[11px] font-bold text-white">
                {initials(accountName)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-white">{accountName}</div>
                <div className="text-[11px] text-white/60">Just now</div>
              </div>
            </div>

            {hasContent ? (
              <div className="my-4 min-w-0">
                {attachment ? (
                  <div className="mb-3">
                    <AttachmentPreview attachment={attachment} className="max-h-56 w-full rounded-lg object-contain" />
                  </div>
                ) : null}
                {text.trim() ? (
                  <p
                    className={cn(
                      "whitespace-pre-wrap break-words text-[17px] font-semibold leading-snug text-white",
                      status.fontClass,
                    )}
                  >
                    <FormattedText text={text} />
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="mx-auto my-8 max-w-[210px] rounded-xl border border-white/10 bg-white/[0.04] px-4 py-6 text-center text-[13px] leading-relaxed text-white/60">
                Your Status preview will appear here as you type or attach a photo or video.
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
              <span className="truncate rounded-full bg-black/25 px-2.5 py-1">Seen by {status.audience}</span>
              <span className="shrink-0">{timeLabel}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-[#141414] shadow-card">
      <div className="flex items-center gap-2.5 bg-[#1e1e1e] px-4 py-3 text-white">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10">
          <Smartphone className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-semibold">{accountName}</div>
          <div className="truncate text-[12px] text-ink-mute">
            {account?.phone ? displayPhone(account.phone) : "WhatsApp number"}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-mute">
          Preview
        </span>
      </div>
      <div className={cn("relative bg-[#171717] p-4", compact ? "min-h-[250px]" : "min-h-[340px]")}>
        <div className="relative">
          <div className="mb-3 flex justify-center">
            <span className="max-w-full truncate rounded-md bg-white/[0.06] px-2.5 py-1 text-[11.5px] font-medium text-ink-mute">
              {recipient ? `To ${recipient}` : "Choose a recipient"}
            </span>
          </div>
          {hasContent ? (
            <div className="ml-auto w-fit max-w-[88%] rounded-xl rounded-tr-sm bg-[#005c4b] px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
              {attachment ? (
                <div className="mb-1.5">
                  <AttachmentPreview attachment={attachment} className="max-h-52 w-full rounded-lg object-cover" />
                </div>
              ) : null}
              {text.trim() ? (
                <p className="whitespace-pre-wrap break-words text-[14.5px] leading-snug text-white">
                  <FormattedText text={text} />
                </p>
              ) : null}
              <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-white/60">
                <span>{timeLabel}</span>
                <Check className="size-3" />
                <Check className="-ml-2 size-3" />
              </div>
            </div>
          ) : (
            <div className="mx-auto mt-10 max-w-[220px] rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-6 text-center text-[13px] leading-relaxed text-ink-mute">
              Your post preview will appear here as you type or attach a file.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
