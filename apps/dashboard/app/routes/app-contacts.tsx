import * as React from "react";
import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import {
  BellOff,
  BellRing,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api, buildQuery, errorCode, errorMessage, isAbort } from "~/lib/api";
import { useDebounced } from "~/lib/hooks";
import type { Contact } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { useWorkspace } from "~/lib/workspace";
import { displayPhone, formatDateShort, previewPhone } from "~/lib/format";
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  Status,
  Textarea,
} from "~/components/ui";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "~/components/shadcn/select";
import { LoadError, UsageMeter } from "~/components/app-bits";
import { useToast } from "~/components/Toast";
import { cn, formatNumber, initials } from "~/lib/utils";

export function meta() {
  return [{ title: "Contacts — PaceSend" }];
}

type FilterKey = "all" | "subscribed" | "opted_out";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "subscribed", label: "Subscribed" },
  { key: "opted_out", label: "Opted out" },
];

const PAGE_SIZE = 20;

function ContactPagination({ page, total, onPage, loading = false }: {
  page: number;
  total: number;
  onPage: (page: number) => void;
  loading?: boolean;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (!total) return null;
  return (
    <nav aria-label="Directory pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft bg-paper/60 px-4 py-3 sm:px-5">
      <span aria-live="polite" className="text-sm text-ink-mute">
        {formatNumber(page * PAGE_SIZE + 1)}–{formatNumber(Math.min(total, (page + 1) * PAGE_SIZE))} of {formatNumber(total)}
      </span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" aria-label="Previous page" disabled={loading || page === 0} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <span className="px-1 text-sm tabular-nums text-ink">Page {page + 1} of {pages}</span>
        <Button size="sm" variant="secondary" aria-label="Next page" disabled={loading || page + 1 >= pages} onClick={() => onPage(page + 1)}>
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </nav>
  );
}

function DirectoryHeading({ title, count }: { title: string; count: number }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line-soft bg-paper/60 px-4 py-3 sm:px-5">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-bright">{formatNumber(count)}</span>
    </div>
  );
}

interface ContactForm {
  name: string;
  phone: string;
  email: string;
  consentSource: string;
  notes: string;
}

const EMPTY_FORM: ContactForm = { name: "", phone: "", email: "", consentSource: "", notes: "" };

type AccountOption = { id: string; label: string; status: string };

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const [contactsRes, accountsRes] = await Promise.all([
      serverApi<{ contacts: Contact[]; total: number }>(request, `/contacts${buildQuery({ filter: "all", limit: PAGE_SIZE })}`),
      serverApi<{ accounts: AccountOption[] }>(request, "/accounts").catch(() => ({ accounts: [] as AccountOption[] })),
    ]);
    return {
      contacts: contactsRes.contacts,
      total: contactsRes.total,
      accounts: accountsRes.accounts,
      error: null as string | null,
    };
  } catch (err) {
    if (err instanceof ServerApiError) {
      return { contacts: [] as Contact[], total: 0, accounts: [] as AccountOption[], error: err.message };
    }
    throw err;
  }
}

export default function ContactsPage() {
  const { me, refresh } = useWorkspace();
  const initialData = useLoaderData<typeof loader>();
  const toast = useToast();
  const country = me.workspace.country || "";

  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [directoryTab, setDirectoryTab] = React.useState<"saved" | "wa_contacts" | "groups">("saved");
  const [accounts, setAccounts] = React.useState<AccountOption[]>(() => initialData.accounts);
  const [selectedAccountId, setSelectedAccountId] = React.useState(() => {
    const list = initialData.accounts;
    return list.find((a) => a.status === "connected")?.id || list[0]?.id || "";
  });
  const [waContacts, setWaContacts] = React.useState<Array<{ id: string; name?: string | null; notify?: string | null; verifiedName?: string | null }>>([]);
  const [waGroups, setWaGroups] = React.useState<Array<{ id: string; subject: string; desc?: string | null; participantCount?: number }>>([]);
  const [waLoading, setWaLoading] = React.useState(false);
  const [waError, setWaError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<FilterKey>("all");
  const [contacts, setContacts] = React.useState<Contact[]>(() => initialData.contacts);
  const [total, setTotal] = React.useState(initialData.total);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(() => initialData.error);
  const [refreshing, setRefreshing] = React.useState(false);

  const [addOpen, setAddOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Contact | null>(null);
  const [optOutTarget, setOptOutTarget] = React.useState<Contact | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Contact | null>(null);
  const [actionLoading, setActionLoading] = React.useState(false);
  const requestRef = React.useRef(0);
  const savedQuery = JSON.stringify([debouncedSearch.trim(), filter]);
  const [savedPaging, setSavedPaging] = React.useState({ key: "", page: 0 });
  const savedPage = savedPaging.key === savedQuery ? savedPaging.page : 0;

  const load = React.useCallback(
    async (mode: "filter" | "manual" | "silent", signal?: AbortSignal) => {
      const reqId = ++requestRef.current;
      if (mode === "filter") setLoading(true);
      if (mode === "manual") setRefreshing(true);
      try {
        const query = buildQuery({ search: debouncedSearch.trim(), filter, limit: PAGE_SIZE, offset: savedPage * PAGE_SIZE });
        const res = await api<{ contacts: Contact[]; total: number }>(`/contacts${query}`, { signal });
        if (reqId !== requestRef.current) return;
        setContacts(res.contacts);
        setTotal(res.total);
        if (savedPage > 0 && savedPage * PAGE_SIZE >= res.total) {
          setSavedPaging({ key: savedQuery, page: Math.max(0, Math.ceil(res.total / PAGE_SIZE) - 1) });
        }
        setError(null);
      } catch (err) {
        if (isAbort(err)) return;
        if (reqId !== requestRef.current) return;
        if (mode !== "silent") setError(errorMessage(err, "Couldn't load your contacts."));
      } finally {
        if (reqId === requestRef.current) {
          if (mode === "filter") setLoading(false);
          if (mode === "manual") setRefreshing(false);
        }
      }
    },
    [debouncedSearch, filter, savedPage, savedQuery],
  );

  const queryKey = JSON.stringify([savedQuery, savedPage]);
  const loadedQueryRef = React.useRef(queryKey);
  React.useEffect(() => {
    if (loadedQueryRef.current === queryKey) return;
    loadedQueryRef.current = queryKey;
    const controller = new AbortController();
    void load("filter", controller.signal);
    return () => controller.abort();
  }, [queryKey, load]);

  const directoryRequest = React.useRef<AbortController | null>(null);
  const [directorySearch, setDirectorySearch] = React.useState("");
  const directoryQuery = useDebounced(directorySearch, 300);
  const directoryKey = JSON.stringify([directoryTab, selectedAccountId, directoryQuery]);
  const [directoryPaging, setDirectoryPaging] = React.useState({ key: "", page: 0 });
  const directoryTotal = directoryTab === "groups" ? waGroups.length : waContacts.length;
  const directoryPage = directoryPaging.key === directoryKey
    ? Math.min(directoryPaging.page, Math.max(0, Math.ceil(directoryTotal / PAGE_SIZE) - 1))
    : 0;
  const directoryStart = directoryPage * PAGE_SIZE;
  const loadWaDirectory = React.useCallback(
    async (kind: "wa_contacts" | "groups", refresh = false) => {
      if (!selectedAccountId) return;
      directoryRequest.current?.abort();
      const controller = new AbortController();
      directoryRequest.current = controller;
      const { signal } = controller;
      setWaLoading(true);
      setWaError(null);
      try {
        const q = buildQuery({ search: directoryQuery.trim(), refresh: refresh ? "true" : undefined });
        if (kind === "wa_contacts") {
          const path = `/accounts/${encodeURIComponent(selectedAccountId)}/wa-contacts`;
          let res = await api<{ contacts: typeof waContacts }>(path + q, { signal });
          if (!signal.aborted && !refresh && !directoryQuery.trim() && !res.contacts?.length &&
            accounts.some(a => a.id === selectedAccountId && a.status === "connected")) {
            res = await api<{ contacts: typeof waContacts }>(path + "?refresh=true", { signal });
          }
          if (!signal.aborted) setWaContacts((res.contacts ?? []).filter(
            wc => !wc.id.endsWith("@lid") || Boolean(wc.name || wc.notify || wc.verifiedName)
          ));
        } else {
          const res = await api<{ groups: typeof waGroups }>(`/accounts/${encodeURIComponent(selectedAccountId)}/wa-groups${q}`, { signal });
          if (!signal.aborted) setWaGroups(res.groups ?? []);
        }
      } catch (err) {
        if (!signal.aborted) setWaError(errorMessage(err, `Couldn't load WhatsApp ${kind === "groups" ? "groups" : "contacts"}.`));
      } finally {
        if (!signal.aborted) setWaLoading(false);
      }
    },
    [selectedAccountId, directoryQuery, accounts],
  );

  React.useEffect(() => {
    if (directoryTab === "wa_contacts" || directoryTab === "groups") {
      void loadWaDirectory(directoryTab, false);
    }
    return () => directoryRequest.current?.abort();
  }, [directoryTab, loadWaDirectory]);

  const maxContacts = me.plan.limits.maxContacts;
  const atLimit = me.usage.contacts >= maxContacts;
  const hasFilters = !!(debouncedSearch.trim() || filter !== "all");

  async function toggleOptOut(contact: Contact) {
    setActionLoading(true);
    try {
      const res = await api<{ contact: Contact; canceled: number }>(`/contacts/${contact.id}`, {
        method: "PATCH",
        body: { optedOut: !contact.optedOut },
      });
      if (res.contact.optedOut) {
        const extra = res.canceled > 0 ? ` ${res.canceled} pending message${res.canceled === 1 ? "" : "s"} canceled.` : "";
        toast.success(`${res.contact.name || displayPhone(res.contact.phone)} is now opted out.${extra}`);
      } else {
        toast.success(`${res.contact.name || displayPhone(res.contact.phone)} is subscribed again.`);
      }
      setOptOutTarget(null);
      setContacts((prev) => prev.map((c) => (c.id === res.contact.id ? res.contact : c)));
      void load("silent");
      void refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't update this contact."));
    } finally {
      setActionLoading(false);
    }
  }

  async function deleteContact(contact: Contact) {
    setActionLoading(true);
    try {
      await api<{ ok: boolean }>(`/contacts/${contact.id}`, { method: "DELETE" });
      toast.success(`${contact.name || displayPhone(contact.phone)} was removed from contacts.`);
      setDeleteTarget(null);
      if (editing?.id === contact.id) setEditing(null);
      void load("silent");
      void refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't delete this contact."));
    } finally {
      setActionLoading(false);
    }
  }

  function onSaved(contact: Contact, mode: "created" | "updated") {
    setAddOpen(false);
    setEditing(null);
    setContacts((prev) => {
      if (mode === "updated") return prev.map((c) => (c.id === contact.id ? contact : c));
      return [contact, ...prev.filter((c) => c.id !== contact.id)];
    });
    void load("silent");
    void refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="People you message"
        description="Save the people you message on WhatsApp, keep track of how they gave consent, and make sure opt-outs are always respected."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (directoryTab === "saved") void load("manual");
                else void loadWaDirectory(directoryTab, true);
              }}
              loading={directoryTab === "saved" ? refreshing : waLoading}
            >
              {!(directoryTab === "saved" ? refreshing : waLoading) ? <RefreshCw className="size-4" /> : null}
              {directoryTab === "saved" ? "Refresh" : "Sync from WhatsApp"}
            </Button>
            <Button onClick={() => setAddOpen(true)} disabled={atLimit}>
              <UserPlus className="size-4" /> Add contact
            </Button>
          </>
        }
      />

      {/* Directory switcher: Saved / WhatsApp contacts / Groups */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-white/[0.06] p-1" role="tablist" aria-label="Directory">
          {(
            [
              { id: "saved", label: "Saved contacts" },
              { id: "wa_contacts", label: "WhatsApp contacts" },
              { id: "groups", label: "Groups" },
            ] as const
          ).map((t) => (
            <Button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={directoryTab === t.id}
              variant={directoryTab === t.id ? "lime" : "ghost"}
              size="sm"
              onClick={() => { setDirectorySearch(""); setDirectoryTab(t.id); }}
              className="h-8 shrink-0 rounded-full px-3 text-[13px] font-medium sm:px-3.5 sm:text-[13.5px]"
            >
              {t.label}
            </Button>
          ))}
        </div>
        {directoryTab !== "saved" && accounts.length > 1 ? (
          <UiSelect value={selectedAccountId} onValueChange={setSelectedAccountId}>
            <UiSelectTrigger aria-label="WhatsApp number" className="h-9 w-auto min-w-[150px] rounded-full text-[13px]">
              <UiSelectValue placeholder="Choose a number" />
            </UiSelectTrigger>
            <UiSelectContent>
              {accounts.map((a) => (
                <UiSelectItem key={a.id} value={a.id}>
                  {a.label}
                </UiSelectItem>
              ))}
            </UiSelectContent>
          </UiSelect>
        ) : null}
      </div>

      {directoryTab !== "saved" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-line-soft p-4">
            <Input type="search" value={directorySearch} onChange={e => setDirectorySearch(e.target.value)}
              aria-label="Search WhatsApp directory"
              placeholder={directoryTab === "groups" ? "Search groups" : "Search by name or phone number"} />
          </div>
          {!selectedAccountId ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="No WhatsApp number connected"
              description="Connect a WhatsApp number first to browse your contacts and groups."
              action={
                <Link to="/app/accounts" className="inline-flex h-9 items-center rounded-full bg-white px-3.5 text-[13.5px] font-semibold text-[#0e0e0e]">
                  Connect number
                </Link>
              }
            />
          ) : waLoading ? (
            <LoadingBlock
              className="py-12"
              label={directoryTab === "groups" ? "Loading WhatsApp groups…" : "Loading WhatsApp contacts…"}
            />
          ) : waError ? (
            <LoadError message={waError} onRetry={() => void loadWaDirectory(directoryTab, true)} />
          ) : directoryQuery.trim() && !(directoryTab === "wa_contacts" ? waContacts : waGroups).length ? (
            <EmptyState title="No matches" description="Try another search or clear the search field." />
          ) : directoryTab === "wa_contacts" ? (
            waContacts.length === 0 ? (
              <EmptyState
                icon={<Users className="size-5" />}
                title="No WhatsApp contacts cached yet"
                description="Click Sync from WhatsApp to pull contacts from your connected number."
                action={
                  <Button variant="secondary" size="sm" onClick={() => void loadWaDirectory("wa_contacts", true)}>
                    <RefreshCw className="size-3.5" /> Sync now
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-line-soft">
                <DirectoryHeading title="WhatsApp contacts" count={directoryTotal} />
                {waContacts.slice(directoryStart, directoryStart + PAGE_SIZE).map((wc) => {
                  const isLid = wc.id.endsWith("@lid");
                  const rawPhone = wc.id.replace(/@(s\.whatsapp\.net|lid)$/i, "");
                  const label = wc.name || wc.notify || wc.verifiedName || (isLid ? "WhatsApp contact" : displayPhone(`+${rawPhone}`));
                  const subtitle = isLid ? "Private WhatsApp ID" : displayPhone(`+${rawPhone}`);
                  const sendTo = isLid ? wc.id : `+${rawPhone}`;
                  return (
                    <div key={wc.id} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.02] sm:gap-3.5 sm:px-5">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line-soft bg-surface-raised text-[12px] font-semibold text-white">
                        {initials(label)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-medium text-white">{label}</div>
                        <div className="truncate font-mono text-[12px] text-ink-mute">{subtitle}</div>
                      </div>
                      <Link
                        to={`/app/schedule?to=${encodeURIComponent(sendTo)}&name=${encodeURIComponent(label)}&accountId=${encodeURIComponent(selectedAccountId)}`}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12.5px] font-medium text-white transition hover:bg-surface-raised"
                      >
                        <MessageSquareText className="size-3.5" /> Message
                      </Link>
                    </div>
                  );
                })}
              </div>
            )
          ) : waGroups.length === 0 ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="No WhatsApp groups found"
              description="Click Sync from WhatsApp to load groups your connected number participates in."
              action={
                <Button variant="secondary" size="sm" onClick={() => void loadWaDirectory("groups", true)}>
                  <RefreshCw className="size-3.5" /> Sync now
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-line-soft">
              <DirectoryHeading title="WhatsApp groups" count={directoryTotal} />
              {waGroups.slice(directoryStart, directoryStart + PAGE_SIZE).map((g) => (
                <div key={g.id} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.02] sm:gap-3.5 sm:px-5">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line-soft bg-surface-raised text-[12px] font-semibold text-white">
                    {initials(g.subject || "G")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-white">{g.subject}</div>
                    <div className="truncate text-[12px] text-ink-mute">
                      {g.participantCount ? `${g.participantCount} members` : g.desc || g.id}
                    </div>
                  </div>
                  <Link
                    to={`/app/schedule?to=${encodeURIComponent(g.id)}&name=${encodeURIComponent(g.subject)}&accountId=${encodeURIComponent(selectedAccountId)}`}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12.5px] font-medium text-white transition hover:bg-surface-raised"
                  >
                    <MessageSquareText className="size-3.5" /> Message group
                  </Link>
                </div>
              ))}
            </div>
          )}
          {!waError && selectedAccountId && !waLoading && (
            <ContactPagination page={directoryPage} total={directoryTotal}
              onPage={page => setDirectoryPaging({ key: directoryKey, page })} />
          )}
        </Card>
      ) : null}

      {directoryTab === "saved" ? (
      <>

      {atLimit ? (
        <Alert
          tone="warn"
          title={`You've reached the ${formatNumber(maxContacts)} contact limit on ${me.plan.name}`}
          action={
            <Link
              to="/app/billing"
              className="inline-flex h-8 items-center justify-center rounded-full border border-warn/30 bg-white/[0.06] px-3.5 text-[15px] font-semibold text-[#fde68a] transition hover:bg-white/[0.12] hover:text-white"
            >
              View plans
            </Link>
          }
        >
          Remove someone you no longer message, or upgrade your plan to save more contacts.
        </Alert>
      ) : null}

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-mute" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, phone number or email"
              aria-label="Search contacts"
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
          <div className="flex h-11 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Filter contacts">
            {FILTERS.map((f) => (
              <Button
                key={f.key}
                type="button"
                variant={filter === f.key ? "light" : "ghost"}
                size="sm"
                onClick={() => setFilter(f.key)}
                className="h-9 rounded-full px-3.5 text-[14.5px] font-semibold"
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="mt-4 border-t border-line-soft pt-3">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-mute">
              {loading ? <RefreshCw className="size-3.5 animate-spin" aria-hidden /> : null}
              {loading ? "Updating contacts…" : (
                <>
                  {me.usage.contacts.toLocaleString()} of {formatNumber(maxContacts)} contacts saved on {me.plan.name}
                </>
              )}
            </span>
            <UsageMeter used={me.usage.contacts} limit={maxContacts} className="w-full sm:max-w-xs" showLabel={false} />
          </div>
        </div>
      </Card>

      {error ? (
        <LoadError message={error} onRetry={() => void load("filter")} />
      ) : contacts.length === 0 ? (
        <Card>
          {hasFilters ? (
            <EmptyState
              icon={<Search className="size-5" />}
              title="No contacts match"
              description="Try a different search or switch the filter to see everyone you've saved."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Users className="size-5" />}
              title="No contacts yet"
              description="Add the people you message most often so you don't have to type their number each time. You can also just type a number when scheduling — we'll save it for you."
              action={
                <Button size="sm" onClick={() => setAddOpen(true)} disabled={atLimit}>
                  <UserPlus className="size-3.5" /> Add your first contact
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <DirectoryHeading title="Saved contacts" count={total} />
          <ul className="divide-y divide-line-soft">
            {contacts.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-paper/40 sm:flex-row sm:items-center sm:px-5">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-full text-[14.5px] font-bold",
                      c.optedOut ? "bg-white/[0.06] text-ink-mute" : "bg-white/10 text-ink-soft",
                    )}
                  >
                    {initials(c.name || c.phone)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-[16px] font-semibold text-ink">{c.name || displayPhone(c.phone)}</span>
                      {c.optedOut ? (
                        <Status tone="red" icon={BellOff}>
                          Opted out
                        </Status>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[14px] text-ink-mute">
                      <span className="tabular">{displayPhone(c.phone)}</span>
                      {c.email ? <span className="truncate">· {c.email}</span> : null}
                      {c.consentSource ? <span className="truncate">· Consent: {c.consentSource}</span> : null}
                    </div>
                    {c.optedOut ? (
                      <div className="mt-1 text-[13.5px] text-danger/90">
                        {c.optOutReason || "Opted out"}
                        {c.optedOutAt ? ` · ${formatDateShort(c.optedOutAt)}` : ""}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-0 min-[420px]:pl-[54px] sm:justify-end sm:pl-0">
                  <Link
                    to={`/app/schedule?contactId=${c.id}`}
                    aria-disabled={c.optedOut}
                    tabIndex={c.optedOut ? -1 : undefined}
                    onClick={(e) => {
                      if (c.optedOut) {
                        e.preventDefault();
                        toast.info("This contact opted out. Resubscribe them first if they asked to receive messages again.");
                      }
                    }}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[15px] font-semibold text-ink transition hover:bg-paper",
                      c.optedOut && "pointer-events-none opacity-45",
                    )}
                  >
                    <MessageSquareText className="size-3.5" /> Message
                  </Link>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => (c.optedOut ? void toggleOptOut(c) : setOptOutTarget(c))}
                    className={cn(
                      "h-8 rounded-full px-2.5 text-[15px] font-semibold",
                      c.optedOut
                        ? "text-white hover:bg-white/[0.08] hover:text-white"
                        : "text-ink-mute hover:bg-danger-soft hover:text-danger",
                    )}
                    title={c.optedOut ? "Resubscribe" : "Mark as opted out"}
                  >
                    {c.optedOut ? <BellRing className="size-3.5" /> : <BellOff className="size-3.5" />}
                    {c.optedOut ? "Resubscribe" : "Opt out"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setEditing(c)}
                    aria-label={`Edit ${c.name || c.phone}`}
                    className="size-8 rounded-full p-0 text-ink-mute hover:bg-white/[0.08] hover:text-ink"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDeleteTarget(c)}
                    aria-label={`Delete ${c.name || c.phone}`}
                    className="size-8 rounded-full p-0 text-ink-mute hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <ContactPagination page={Math.min(savedPage, Math.max(0, Math.ceil(total / PAGE_SIZE) - 1))} total={total} loading={loading}
            onPage={page => setSavedPaging({ key: savedQuery, page })} />
        </Card>
      )}
      </>
      ) : null}

      <ContactFormModal
        open={addOpen}
        mode="create"
        country={country}
        onClose={() => setAddOpen(false)}
        onSaved={(contact) => onSaved(contact, "created")}
      />

      <ContactFormModal
        open={!!editing}
        mode="edit"
        contact={editing}
        country={country}
        onClose={() => setEditing(null)}
        onSaved={(contact) => onSaved(contact, "updated")}
      />

      <ConfirmDialog
        open={!!optOutTarget}
        onClose={() => (actionLoading ? undefined : setOptOutTarget(null))}
        onConfirm={() => {
          if (optOutTarget) void toggleOptOut(optOutTarget);
        }}
        title="Mark this contact as opted out?"
        description={
          optOutTarget ? (
            <>
              <span className="font-semibold text-ink">{optOutTarget.name || displayPhone(optOutTarget.phone)}</span> won&apos;t receive any
              more WhatsApp messages from you. Any pending messages for them will be canceled automatically. Only resubscribe if they ask you to.
            </>
          ) : null
        }
        confirmLabel="Mark opted out"
        tone="danger"
        loading={actionLoading}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => (actionLoading ? undefined : setDeleteTarget(null))}
        onConfirm={() => {
          if (deleteTarget) void deleteContact(deleteTarget);
        }}
        title="Delete this contact?"
        description={
          deleteTarget ? (
            <>
              <span className="font-semibold text-ink">{deleteTarget.name || displayPhone(deleteTarget.phone)}</span> will be removed from
              your contacts. Your message history stays intact.
            </>
          ) : null
        }
        confirmLabel="Delete contact"
        tone="danger"
        loading={actionLoading}
      />
    </div>
  );
}

function ContactFormModal({
  open,
  mode,
  contact,
  country,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  contact?: Contact | null;
  country: string;
  onClose: () => void;
  onSaved: (contact: Contact) => void;
}) {
  const toast = useToast();
  const [form, setForm] = React.useState<ContactForm>(EMPTY_FORM);
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setFormError(null);
    setSaving(false);
    if (mode === "edit" && contact) {
      setForm({
        name: contact.name ?? "",
        phone: contact.phone,
        email: contact.email ?? "",
        consentSource: contact.consentSource ?? "",
        notes: contact.notes ?? "",
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, mode, contact]);

  function set<K extends keyof ContactForm>(key: K, value: ContactForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const normalized = previewPhone(form.phone, country);
  const phoneHint =
    mode === "edit"
      ? undefined
      : !form.phone.trim()
        ? country === "NG"
          ? "Nigerian numbers can be typed as 0803… — we'll add +234 automatically."
          : "Include the country code, e.g. +1 555 123 4567."
        : normalized
          ? `Will be saved as ${displayPhone(normalized)}`
          : "Keep typing — we'll format the number as you go.";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (mode === "edit" && contact) {
      setSaving(true);
      try {
        const res = await api<{ contact: Contact }>(`/contacts/${contact.id}`, {
          method: "PATCH",
          body: {
            name: form.name.trim(),
            email: form.email.trim(),
            consentSource: form.consentSource.trim(),
            notes: form.notes.trim(),
          },
        });
        toast.success("Contact updated.");
        onSaved(res.contact);
      } catch (err) {
        setFormError(errorMessage(err, "Couldn't save this contact."));
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!form.phone.trim() || !normalized) {
      setFormError("Enter a valid phone number, including the country code if outside your workspace country.");
      return;
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError("That email address doesn't look right.");
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ contact: Contact }>("/contacts", {
        method: "POST",
        body: {
          phone: normalized,
          name: form.name.trim() || undefined,
          email: form.email.trim() || undefined,
          consentSource: form.consentSource.trim() || undefined,
          notes: form.notes.trim() || undefined,
        },
      });
      toast.success(`${res.contact.name || displayPhone(res.contact.phone)} was added to contacts.`);
      onSaved(res.contact);
    } catch (err) {
      if (errorCode(err) === "contact_exists") {
        setFormError("You already have a contact with that number. Search for them above to edit instead.");
      } else {
        setFormError(errorMessage(err, "Couldn't add this contact."));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={mode === "edit" ? "Edit contact" : "Add a contact"}
      description={
        mode === "edit"
          ? "Update their details. Phone numbers can't be changed — add a new contact instead."
          : "Save someone you message on WhatsApp so scheduling takes two taps next time."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="contact-form" loading={saving}>
            {mode === "edit" ? "Save changes" : "Add contact"}
          </Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          label="Phone number"
          htmlFor="contact-phone"
          required={mode === "create"}
          hint={phoneHint}
        >
          <Input
            id="contact-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder={country === "NG" ? "e.g. 0803 123 4567" : "e.g. +1 555 123 4567"}
            value={form.phone}
            disabled={mode === "edit"}
            onChange={(e) => set("phone", e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="contact-name" optional>
            <Input
              id="contact-name"
              placeholder="e.g. Ada Obi"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={120}
            />
          </Field>
          <Field label="Email" htmlFor="contact-email" optional>
            <Input
              id="contact-email"
              type="email"
              placeholder="ada@example.com"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              maxLength={200}
            />
          </Field>
        </div>
        <Field
          label="Consent source"
          htmlFor="contact-consent"
          optional
          hint="Where they agreed to receive WhatsApp messages from you — e.g. “Filled the booking form on 12 Jan” or “Existing customer, asked for pickup alerts”."
        >
          <Input
            id="contact-consent"
            placeholder="e.g. Booking form, 12 Jan 2026"
            value={form.consentSource}
            onChange={(e) => set("consentSource", e.target.value)}
            maxLength={300}
          />
        </Field>
        <Field label="Notes" htmlFor="contact-notes" optional>
          <Textarea
            id="contact-notes"
            placeholder="Orders, preferences, or anything helpful to remember."
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
            maxLength={2000}
            rows={3}
          />
        </Field>
        {formError ? (
          <div className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[14.5px] font-medium text-[#fecaca]" role="alert">
            {formError}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
