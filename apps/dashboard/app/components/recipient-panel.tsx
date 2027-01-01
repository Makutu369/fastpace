import * as React from "react";
import {
  Check,
  CheckCircle2,
  CircleDashed,
  Phone,
  RefreshCw,
  Search,
  Users,
  UsersRound,
} from "lucide-react";
import { Input, inputClasses } from "~/components/ui";
import type { Contact, WaContact, WaGroup } from "~/lib/types";
import { displayPhone, previewPhone } from "~/lib/format";
import { cn, initials } from "~/lib/utils";

export type RecipientTab = "groups" | "contacts" | "status";

const TABS: Array<{
  id: RecipientTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "groups", label: "Groups", icon: UsersRound },
  { id: "contacts", label: "Contacts", icon: Users },
  { id: "status", label: "Status", icon: CircleDashed },
];

const STATUS_AUDIENCE_OPTIONS: Array<{
  id: "all" | "selected" | "custom";
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "all", label: "All contacts", icon: Users },
  { id: "selected", label: "Selected", icon: CheckCircle2 },
  { id: "custom", label: "Numbers", icon: Phone },
];

export interface RecipientPanelProps {
  target: "contact" | "group" | "status" | "manual";
  onSelectTab: (tab: RecipientTab) => void;
  contacts: Contact[];
  selectedContactId: string;
  onSelectContact: (contact: Contact) => void;
  country: string;
  manualPhone: string;
  onManualPhoneChange: (value: string) => void;
  onUseManual: () => void;
  namedRecipient: { to: string; name: string } | null;
  onClearNamed: () => void;
  groups: WaGroup[];
  groupsLoading: boolean;
  onRefreshGroups: () => void;
  selectedGroupJid: string;
  selectedGroupLabel?: string;
  onSelectGroup: (group: WaGroup) => void;
  accountLabel?: string;
  statusNote?: string;
  statusAudience: "all" | "selected" | "custom";
  onStatusAudienceChange: (audience: "all" | "selected" | "custom") => void;
  statusContacts: WaContact[];
  statusContactsLoading: boolean;
  statusContactsError?: string | null;
  statusSelectedContacts: string[];
  onToggleStatusContact: (id: string) => void;
  statusCustomNumbers: string;
  onStatusCustomNumbersChange: (value: string) => void;
}

export function RecipientPanel({
  target,
  onSelectTab,
  contacts,
  selectedContactId,
  onSelectContact,
  country,
  manualPhone,
  onManualPhoneChange,
  onUseManual,
  namedRecipient,
  onClearNamed,
  groups,
  groupsLoading,
  onRefreshGroups,
  selectedGroupJid,
  selectedGroupLabel,
  onSelectGroup,
  accountLabel,
  statusNote,
  statusAudience,
  onStatusAudienceChange,
  statusContacts,
  statusContactsLoading,
  statusContactsError,
  statusSelectedContacts,
  onToggleStatusContact,
  statusCustomNumbers,
  onStatusCustomNumbersChange,
}: RecipientPanelProps) {
  const activeTab: RecipientTab = target === "group" ? "groups" : target === "status" ? "status" : "contacts";
  const [query, setQuery] = React.useState("");
  const [statusQuery, setStatusQuery] = React.useState("");
  const [contactTotal, setContactTotal] = React.useState(contacts.length);

  React.useEffect(() => {
    setContactTotal(contacts.length);
  }, [contacts]);

  React.useEffect(() => {
    setQuery("");
  }, [activeTab]);

  const normalizedManual = React.useMemo(() => previewPhone(manualPhone, country), [manualPhone, country]);
  const manualOptOut = React.useMemo(
    () => (normalizedManual ? contacts.find((c) => c.phone === normalizedManual && c.optedOut) : undefined),
    [contacts, normalizedManual],
  );

  const filteredContacts = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!q) return contacts;
    return contacts.filter((c) => {
      const nameMatch = (c.name || "").toLowerCase().includes(q);
      const phoneMatch = digits.length > 0 && c.phone.includes(digits);
      return nameMatch || phoneMatch;
    });
  }, [contacts, query]);

  const filteredGroups = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => (g.subject || "").toLowerCase().includes(q));
  }, [groups, query]);

  const visibleStatusContacts = React.useMemo(() => {
    const visible = statusContacts.filter(
      (c) => !c.id.endsWith("@lid") || Boolean(c.name || c.notify || c.verifiedName),
    );
    const q = statusQuery.trim().toLowerCase();
    if (!q) return visible;
    return visible.filter((c) =>
      [c.name, c.notify, c.verifiedName, c.id].some((value) => (value || "").toLowerCase().includes(q)),
    );
  }, [statusContacts, statusQuery]);

  const selectedGroupKnown = groups.some((g) => g.id === selectedGroupJid);
  const showFallbackGroup = Boolean(selectedGroupJid) && !selectedGroupKnown && !groupsLoading;

  const countLabel =
    activeTab === "groups"
      ? groupsLoading
        ? "Loading…"
        : `${groups.length} group${groups.length === 1 ? "" : "s"}`
      : activeTab === "contacts"
        ? `${contactTotal} contact${contactTotal === 1 ? "" : "s"}`
        : statusAudience === "all"
          ? "All contacts"
          : statusAudience === "selected"
            ? `${statusSelectedContacts.length} selected`
            : "Custom numbers";

  return (
    <div className="flex min-h-0 flex-col lg:h-full">
      {/* Header + rounded recipient selector */}
      <div className="shrink-0 space-y-3 px-5 pb-4 pt-5 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">
            Send to
          </span>
          <span className="text-[12px] text-ink-mute">{countLabel}</span>
        </div>

        <div
          className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.03] p-1"
          role="tablist"
          aria-label="Recipient type"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={cn(
                  "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-[12.5px] font-semibold transition focus-visible:outline-2 focus-visible:outline-white/70",
                  active ? "bg-white text-[#0e0e0e]" : "text-ink-mute hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab !== "status" ? (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-mute" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={activeTab === "groups" ? "Search groups" : "Search contacts"}
              aria-label={activeTab === "groups" ? "Search groups" : "Search contacts"}
              className={cn(inputClasses, "h-10 pl-9 text-[13.5px]")}
            />
          </div>
        ) : null}
      </div>

      {activeTab === "status" ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5 sm:px-6 lg:max-h-none max-h-[60vh]">
          <div className="pt-2 text-center">
            <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-white/[0.06] text-ink-soft">
              <CircleDashed className="size-4.5" />
            </span>
            <div className="mt-2.5 text-[14px] font-semibold text-ink">Post to your Status</div>
            <p className="mx-auto mt-1 max-w-[240px] text-[12px] leading-relaxed text-ink-mute">
              Statuses disappear after 24 hours. There&apos;s no list to pick from — choose who should see it below.
            </p>
          </div>

          <div className="space-y-2 border-t border-line-soft pt-4">
            <span className="block text-[12px] font-medium text-ink-mute">Who can see it?</span>
            <div
              className="grid grid-cols-3 gap-1 rounded-full border border-white/[0.07] bg-white/[0.03] p-1"
              role="group"
              aria-label="Status audience"
            >
              {STATUS_AUDIENCE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = statusAudience === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onStatusAudienceChange(option.id)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex h-8 items-center justify-center gap-1 rounded-full px-1.5 text-[11.5px] font-semibold transition focus-visible:outline-2 focus-visible:outline-white/70",
                      active ? "bg-white text-[#0e0e0e]" : "text-ink-mute hover:text-ink",
                    )}
                  >
                    <Icon className="size-3 shrink-0" />
                    {option.label}
                  </button>
                );
              })}
            </div>

            {statusAudience === "all" ? (
              <p className="pt-1 text-[12px] leading-relaxed text-ink-mute">
                Goes out to everyone who has this number saved. Your WhatsApp privacy settings still decide who can
                actually see it.
              </p>
            ) : statusAudience === "selected" ? (
              <div className="space-y-2 pt-1">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-mute" />
                  <input
                    value={statusQuery}
                    onChange={(e) => setStatusQuery(e.target.value)}
                    placeholder="Search WhatsApp contacts"
                    aria-label="Search WhatsApp contacts"
                    className={cn(inputClasses, "h-9 pl-9 text-[13px]")}
                  />
                </div>
                {statusContactsLoading ? (
                  <ul className="space-y-1 px-1 py-1">
                    {Array.from({ length: 4 }, (_, i) => (
                      <li key={i} className="flex items-center gap-2.5 py-1.5">
                        <span className="size-7 animate-pulse rounded-full bg-white/[0.06]" />
                        <span className="h-3.5 flex-1 animate-pulse rounded-full bg-white/[0.06]" />
                      </li>
                    ))}
                  </ul>
                ) : statusContactsError ? (
                  <p className="px-1 py-3 text-[12px] leading-relaxed text-danger">{statusContactsError}</p>
                ) : (
                  <ul className="no-scrollbar max-h-[min(32vh,240px)] space-y-0.5 overflow-y-auto pr-0.5">
                    {visibleStatusContacts.map((c) => {
                      const active = statusSelectedContacts.includes(c.id);
                      const label = c.name || c.notify || c.verifiedName || c.id;
                      return (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => onToggleStatusContact(c.id)}
                            aria-pressed={active}
                            className={cn(
                              "flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition",
                              active ? "bg-white/[0.08]" : "hover:bg-white/[0.05]",
                            )}
                          >
                            <span
                              className={cn(
                                "flex size-5 shrink-0 items-center justify-center rounded-md border transition",
                                active ? "border-white bg-white text-[#0e0e0e]" : "border-white/15 text-transparent",
                              )}
                            >
                              <Check className="size-3" strokeWidth={3} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12.5px] font-medium text-ink">{label}</span>
                              {c.name && (c.notify || c.verifiedName) ? (
                                <span className="block truncate text-[11.5px] text-ink-mute">
                                  {c.notify || c.verifiedName}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {visibleStatusContacts.length === 0 ? (
                      <li className="px-2 py-4 text-center text-[12px] leading-relaxed text-ink-mute">
                        {statusQuery.trim() ? "No contacts match your search." : "No WhatsApp contacts synced yet."}
                      </li>
                    ) : null}
                  </ul>
                )}
                <div className="flex items-center justify-between gap-2 border-t border-line-soft px-1 pt-2 text-[11.5px] text-ink-mute">
                  <span>{statusSelectedContacts.length} selected</span>
                  {statusSelectedContacts.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        for (const id of [...statusSelectedContacts]) onToggleStatusContact(id);
                      }}
                      className="rounded-full px-2 py-0.5 font-medium text-ink-soft transition hover:bg-white/[0.08] hover:text-white"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 pt-1">
                <textarea
                  value={statusCustomNumbers}
                  onChange={(e) => onStatusCustomNumbersChange(e.target.value)}
                  rows={3}
                  placeholder="+233 20 123 4567, +1 555 123 4567"
                  aria-label="Status recipients phone numbers"
                  className={cn(
                    inputClasses,
                    "min-h-[84px] resize-y rounded-xl px-3 py-2.5 text-[13px] leading-relaxed",
                  )}
                />
                <p className="text-[11.5px] leading-relaxed text-ink-mute">
                  One number or several, separated by commas or new lines. Include the country code.
                </p>
              </div>
            )}
          </div>

          {statusNote ? <p className="text-[12px] leading-relaxed text-ink-mute">{statusNote}</p> : null}
        </div>
      ) : activeTab === "groups" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 max-h-[46vh] lg:max-h-none">
            {showFallbackGroup ? (
              <li>
                <button
                  type="button"
                  onClick={() => onSelectGroup({ id: selectedGroupJid, subject: selectedGroupLabel || selectedGroupJid })}
                  className="flex w-full items-center gap-2.5 rounded-2xl bg-white/[0.08] px-2.5 py-2 text-left"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-ink-soft">
                    <UsersRound className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink">
                      {selectedGroupLabel || selectedGroupJid}
                    </span>
                    <span className="block truncate text-[12px] text-ink-mute">WhatsApp group</span>
                  </span>
                  <Check className="size-4 shrink-0 text-white" />
                </button>
              </li>
            ) : null}
            {groupsLoading
              ? Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="flex items-center gap-2.5 px-2.5 py-2">
                    <span className="size-8 shrink-0 animate-pulse rounded-full bg-white/[0.06]" />
                    <span className="h-3.5 flex-1 animate-pulse rounded-full bg-white/[0.06]" />
                  </li>
                ))
              : filteredGroups.map((g) => {
                  const active = g.id === selectedGroupJid;
                  return (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => onSelectGroup(g)}
                        aria-pressed={active}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left transition",
                          active ? "bg-white/[0.08]" : "hover:bg-white/[0.06]",
                        )}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-ink-soft">
                          <UsersRound className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium text-ink">
                            {g.subject || "Unnamed group"}
                          </span>
                          <span className="block truncate text-[12px] text-ink-mute">
                            {g.participantCount ? `${g.participantCount} participants` : "WhatsApp group"}
                          </span>
                        </span>
                        {active ? <Check className="size-4 shrink-0 text-white" /> : null}
                      </button>
                    </li>
                  );
                })}
            {!groupsLoading && filteredGroups.length === 0 && !showFallbackGroup ? (
              <li className="px-3 py-8 text-center text-[13px] leading-relaxed text-ink-mute">
                {query.trim()
                  ? `No groups match “${query.trim()}”.`
                  : "No groups found on this number yet. Sync to pull them from WhatsApp."}
              </li>
            ) : null}
          </ul>
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line-soft px-5 py-3 text-[11.5px] text-ink-mute sm:px-6">
            <span className="truncate">
              {accountLabel ? `From ${accountLabel}` : "Groups come from the selected number"}
            </span>
            <button
              type="button"
              onClick={onRefreshGroups}
              disabled={groupsLoading}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 text-[12px] font-medium text-ink-soft transition hover:bg-white/[0.12] hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3", groupsLoading && "animate-spin")} />
              {groupsLoading ? "Syncing…" : "Sync"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 max-h-[52vh] lg:max-h-none">
            {target === "manual" ? (
              <div className="space-y-2 border-b border-line-soft px-2.5 pb-4 pt-2">
                {namedRecipient ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-ink-soft">
                        {initials(namedRecipient.name)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px] font-medium text-white">
                          {namedRecipient.name}
                        </span>
                        <span className="block truncate text-[12px] text-ink-mute">
                          {displayPhone(namedRecipient.to)}
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onClearNamed}
                      className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink-mute transition hover:bg-white/[0.08] hover:text-white"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <>
                    <label htmlFor="manual-phone" className="block text-[12px] font-medium text-ink-mute">
                      Phone number
                    </label>
                    <Input
                      id="manual-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      placeholder={country === "NG" ? "e.g. 0803 123 4567" : "e.g. +1 555 123 4567"}
                      value={manualPhone}
                      onChange={(e) => onManualPhoneChange(e.target.value)}
                      className="h-9 text-[13.5px]"
                    />
                    <p className="text-[11.5px] leading-relaxed text-ink-mute">
                      {manualPhone.trim() && !normalizedManual
                        ? "Keep typing — we'll format the number as you go."
                        : normalizedManual
                          ? `Will be sent to ${displayPhone(normalizedManual)}`
                          : "Include the country code for numbers outside your workspace country."}
                    </p>
                    {manualOptOut ? (
                      <p className="text-[11.5px] font-medium text-danger">
                        That number belongs to an opted-out contact.
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            <ul className="space-y-0.5">
              {filteredContacts.map((c) => {
                const active = target === "contact" && c.id === selectedContactId;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!c.optedOut) onSelectContact(c);
                      }}
                      disabled={c.optedOut}
                      aria-pressed={active}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left transition",
                        c.optedOut
                          ? "cursor-not-allowed opacity-55"
                          : active
                            ? "bg-white/[0.08]"
                            : "hover:bg-white/[0.06]",
                      )}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-bold text-ink-soft">
                        {initials(c.name || c.phone)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-ink">
                          {c.name || displayPhone(c.phone)}
                        </span>
                        <span className="block truncate text-[12px] text-ink-mute">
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
                <li className="px-3 py-8 text-center text-[13px] leading-relaxed text-ink-mute">
                  {query.trim()
                    ? `No contacts match “${query.trim()}”.`
                    : "No saved contacts yet. Use a phone number instead."}
                </li>
              ) : null}
            </ul>
          </div>

          <div className="shrink-0 border-t border-line-soft px-5 py-3 sm:px-6">
            <button
              type="button"
              onClick={onUseManual}
              className={cn(
                "inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition",
                target === "manual"
                  ? "border-transparent bg-white text-[#0e0e0e]"
                  : "border-white/[0.07] bg-white/[0.03] text-ink-soft hover:bg-white/[0.08] hover:text-white",
              )}
            >
              <Phone className="size-3.5" />
              {target === "manual" ? "Sending to a number" : "Use a phone number instead"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
