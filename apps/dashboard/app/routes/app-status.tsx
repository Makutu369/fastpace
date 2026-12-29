import * as React from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  Check,
  CheckCircle,
  Image as ImageIcon,
  Search,
  Send,
  Smartphone,
  Type,
  Upload,
  X,
} from "lucide-react";
import { api, errorMessage } from "~/lib/api";
import { useWorkspace } from "~/lib/workspace";
import type { Account } from "~/lib/types";
import { cn } from "~/lib/utils";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, Textarea, buttonClasses } from "~/components/ui";
import { LoadError } from "~/components/app-bits";
import { useToast } from "~/components/Toast";

export function meta() {
  return [{ title: "WhatsApp Status — Fastpace" }];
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

const AUDIENCE_OPTIONS: Array<{ id: Audience; title: string; desc: string }> = [
  { id: "all", title: "All contacts", desc: "Everyone synced to this number" },
  { id: "selected", title: "Selected contacts", desc: "Pick from WhatsApp contacts" },
  { id: "custom", title: "Phone numbers", desc: "Test unsaved recipients" },
];

function parseCustomNumbers(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function toLocalDateTimeInput(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function StatusPage() {
  const { me } = useWorkspace();
  const toast = useToast();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [accounts, setAccounts] = React.useState<Account[] | null>(null);
  const [accountId, setAccountId] = React.useState("");
  const [loadError, setLoadError] = React.useState<string | null>(null);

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

  const [audience, setAudience] = React.useState<Audience>("all");
  const [waContacts, setWaContacts] = React.useState<WaContact[]>([]);
  const [contactsLoading, setContactsLoading] = React.useState(false);
  const [contactsError, setContactsError] = React.useState<string | null>(null);
  const [contactSearch, setContactSearch] = React.useState("");
  const [selectedContacts, setSelectedContacts] = React.useState<string[]>([]);
  const [customNumbers, setCustomNumbers] = React.useState("");

  React.useEffect(() => {
    api<{ accounts: Account[] }>("/accounts")
      .then((res) => {
        setAccounts(res.accounts);
        setAccountId(res.accounts.find((a) => a.status === "connected")?.id ?? res.accounts[0]?.id ?? "");
      })
      .catch((err) => setLoadError(errorMessage(err, "Couldn't load your WhatsApp numbers.")));
  }, []);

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

  const filteredContacts = React.useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return waContacts;
    return waContacts.filter((contact) =>
      [contact.name, contact.notify, contact.verifiedName, contact.id].some((value) =>
        (value || "").toLowerCase().includes(q),
      ),
    );
  }, [contactSearch, waContacts]);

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
    const custom = parseCustomNumbers(customNumbers);
    if (custom.length === 0) {
      return { error: "Add at least one phone number, or switch the audience back to all contacts." };
    }
    return { recipients: custom };
  }

  function onPickFile(picked: File | null) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(picked);
    setPreviewUrl(picked ? URL.createObjectURL(picked) : null);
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
    setSubmitting(true);
    try {
      if (mode === "text") {
        if (scheduled && scheduledFor) {
          await api(`/accounts/${encodeURIComponent(accountId)}/status/schedule`, {
            method: "POST",
            body: {
              text: text.trim(),
              backgroundColor: bgColor,
              font: fontId,
              scheduledFor: scheduledFor.toISOString(),
              ...(recipients ? { recipients } : {}),
            },
          });
          setText("");
          setScheduledFor(null);
          setScheduled(false);
          toast.success("WhatsApp status scheduled.");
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
        if (scheduled && scheduledFor) {
          const form = new FormData();
          form.set("file", file);
          if (caption.trim()) form.set("caption", caption.trim());
          form.set("scheduledFor", scheduledFor.toISOString());
          if (recipients) form.set("recipients", JSON.stringify(recipients));
          await api(`/accounts/${encodeURIComponent(accountId)}/status/schedule`, {
            method: "POST",
            body: form,
          });
          onPickFile(null);
          setCaption("");
          setScheduledFor(null);
          setScheduled(false);
          toast.success("WhatsApp status scheduled.");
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
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't post your WhatsApp status."));
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) return <LoadError message={loadError} />;
  if (!accounts) return <div className="skeleton h-[420px] rounded-2xl" />;

  if (accounts.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="WhatsApp Status" description="Post text or image updates to your WhatsApp Status." />
        <Card>
          <EmptyState
            icon={<Smartphone className="size-5" />}
            title="Connect a WhatsApp number first"
            description="Link your WhatsApp number to post status updates directly from Fastpace."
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp Status"
        description="Post a text or image update to your WhatsApp Status (visible for 24 hours)."
      />

      <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="space-y-5 p-5 sm:p-6">
          <Field label="Post from" htmlFor="status-account">
            <Select id="status-account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} · {a.status === "connected" ? "Connected" : a.status.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Schedule" optional>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                id="status-schedule"
                value={scheduled ? "1" : "0"}
                onChange={(e) => {
                  const next = e.target.value === "1";
                  setScheduled(next);
                  if (!next) setScheduledFor(null);
                }}
                className="w-32"
              >
                <option value="0">Post now</option>
                <option value="1">Schedule</option>
              </Select>
              {scheduled && (
                <>
                  <Input
                    type="datetime-local"
                    aria-label="Scheduled date and time"
                    value={toLocalDateTimeInput(scheduledFor)}
                    min={toLocalDateTimeInput(new Date())}
                    onChange={(e) => setScheduledFor(e.target.value ? new Date(e.target.value) : null)}
                    className="w-56 [color-scheme:dark]"
                  />
                  {scheduledFor ? (
                    <button
                      type="button"
                      onClick={() => setScheduledFor(null)}
                      className="rounded-lg px-2 py-1 text-xs text-ink-mute transition hover:bg-white/10 hover:text-white"
                      aria-label="Clear schedule"
                    >
                      Clear
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </Field>

          <Field
            label="Audience"
            hint="Your WhatsApp privacy settings still decide who can actually see the status."
          >
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-3">
                {AUDIENCE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setAudience(option.id)}
                    aria-pressed={audience === option.id}
                    className={cn(
                      "rounded-xl border px-3 py-2.5 text-left transition",
                      audience === option.id
                        ? "border-white/40 bg-white/[0.08]"
                        : "border-line bg-surface hover:border-white/20",
                    )}
                  >
                    <div className="text-[13.5px] font-medium text-white">{option.title}</div>
                    <div className="text-[11.5px] text-ink-mute">{option.desc}</div>
                  </button>
                ))}
              </div>

              {audience === "selected" ? (
                <div className="space-y-2 rounded-xl border border-line bg-surface/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="relative flex-1">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-mute"
                        aria-hidden
                      />
                      <Input
                        value={contactSearch}
                        onChange={(e) => setContactSearch(e.target.value)}
                        placeholder="Search WhatsApp contacts"
                        className="h-9 pl-8 text-[13px]"
                        aria-label="Search WhatsApp contacts"
                      />
                    </div>
                    {selectedContacts.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelectedContacts([])}
                        className="shrink-0 rounded-lg px-2 py-1 text-xs text-ink-mute transition hover:bg-white/10 hover:text-white"
                      >
                        Clear ({selectedContacts.length})
                      </button>
                    ) : null}
                  </div>
                  {contactsLoading ? (
                    <div className="py-4 text-center text-xs text-ink-mute">Loading contacts…</div>
                  ) : contactsError ? (
                    <div className="py-4 text-center text-xs text-danger">{contactsError}</div>
                  ) : filteredContacts.length === 0 ? (
                    <div className="py-4 text-center text-xs text-ink-mute">
                      {waContacts.length === 0
                        ? "No WhatsApp contacts synced for this number yet."
                        : "No contacts match your search."}
                    </div>
                  ) : (
                    <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                      {filteredContacts.map((contact) => {
                        const checked = selectedContacts.includes(contact.id);
                        const label = contact.name || contact.notify || contact.verifiedName || contact.id;
                        return (
                          <button
                            key={contact.id}
                            type="button"
                            onClick={() => toggleContact(contact.id)}
                            aria-pressed={checked}
                            className={cn(
                              "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition",
                              checked
                                ? "bg-white/[0.08] text-white"
                                : "text-ink-soft hover:bg-white/[0.04] hover:text-white",
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[13px] font-medium">{label}</span>
                              <span className="block truncate text-[11.5px] text-ink-mute">
                                {contact.id.replace(/@.*/, "")}
                              </span>
                            </span>
                            <span
                              className={cn(
                                "flex size-4 shrink-0 items-center justify-center rounded border",
                                checked ? "border-white bg-white text-black" : "border-white/20",
                              )}
                            >
                              {checked ? <Check className="size-3" /> : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}

              {audience === "custom" ? (
                <div className="space-y-2 rounded-xl border border-line bg-surface/60 p-3">
                  <Textarea
                    value={customNumbers}
                    onChange={(e) => setCustomNumbers(e.target.value)}
                    rows={3}
                    placeholder="e.g. 2348012345678, 2348098765432"
                    className="min-h-[80px]"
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

          <div className="inline-flex rounded-xl bg-white/[0.06] p-1" role="tablist" aria-label="Status type">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "text"}
              onClick={() => setMode("text")}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition",
                mode === "text" ? "bg-surface-raised text-white shadow-xs ring-1 ring-white/[0.08]" : "text-ink-mute hover:text-ink-soft",
              )}
            >
              <Type className="size-3.5" /> Text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "image"}
              onClick={() => setMode("image")}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition",
                mode === "image" ? "bg-surface-raised text-white shadow-xs ring-1 ring-white/[0.08]" : "text-ink-mute hover:text-ink-soft",
              )}
            >
              <ImageIcon className="size-3.5" /> Image / Video
            </button>
          </div>

          {mode === "text" ? (
            <div className="space-y-4">
              <Field label="Status text" htmlFor="status-text">
                <Textarea
                  id="status-text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={700}
                  placeholder="Share an update, offer, or announcement…"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-[12.5px] font-medium text-ink-mute">Background</div>
                  <div className="flex items-center gap-2">
                    {BG_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setBgColor(c.hex)}
                        title={c.label}
                        aria-label={`Background ${c.label}`}
                        className={cn(
                          "size-7 rounded-lg border transition",
                          bgColor === c.hex ? "scale-110 border-white ring-2 ring-white/25" : "border-white/15 hover:border-white/40",
                        )}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[12.5px] font-medium text-ink-mute">Font</div>
                  <div className="flex items-center gap-1 rounded-lg bg-white/[0.05] p-1">
                    {FONTS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFontId(f.id)}
                        className={cn(
                          "rounded-md px-2.5 py-1 text-[12px] font-medium transition",
                          fontId === f.id ? "bg-surface-raised text-white" : "text-ink-mute hover:text-ink-soft",
                        )}
                      >
                        {f.label}
                      </button>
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
                onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-white">{file.name}</div>
                    <div className="text-[12px] text-ink-mute">{Math.max(1, Math.round(file.size / 1024))} KB</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPickFile(null)}
                    aria-label="Remove file"
                    className="rounded-lg p-1.5 text-ink-mute transition hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-paper-deep/60 px-6 py-10 text-center transition hover:border-white/25 hover:bg-white/[0.02]"
                >
                  <Upload className="size-5 text-ink-mute" />
                  <div className="text-[14px] font-medium text-white">Click to upload an image or video</div>
                  <div className="text-[12.5px] text-ink-mute">JPG, PNG, or MP4</div>
                </button>
              )}

              <Field label="Caption" htmlFor="status-caption" optional>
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
            <div className="text-[12px] text-ink-mute">
              {audience === "all"
                ? "Audience: all synced contacts"
                : audience === "selected"
                  ? `Audience: ${selectedContacts.length} selected contact${selectedContacts.length === 1 ? "" : "s"}`
                  : `Audience: ${parseCustomNumbers(customNumbers).length} phone number${parseCustomNumbers(customNumbers).length === 1 ? "" : "s"}`}
            </div>
            <Button type="submit" loading={submitting} disabled={scheduled && !scheduledFor}>
              {scheduled && scheduledFor ? (
                <>
                  <CheckCircle className="size-3.5" /> Schedule
                </>
              ) : mode === "text" ? (
                <>
                  <Send className="size-3.5" /> Post status
                </>
              ) : (
                <>
                  <Upload className="size-3.5" /> Post status
                </>
              )}
            </Button>
          </div>
        </Card>

        {/* Live Status Preview */}
        <div className="space-y-2.5">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-mute">Preview</div>
          <div
            className="relative flex aspect-[9/16] max-h-[460px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-line-soft p-6 text-center"
            style={{ backgroundColor: mode === "text" ? bgColor : "#0a0a0a" }}
          >
            <div className="absolute left-3 right-3 top-3 flex gap-1">
              <span className="h-0.5 flex-1 rounded-full bg-white/80" />
            </div>
            <div className="absolute left-3.5 top-5 flex items-center gap-2 text-left">
              <span className="flex size-7 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold text-white">
                {(me.workspace.name || "W").slice(0, 1).toUpperCase()}
              </span>
              <div>
                <div className="text-[12px] font-semibold leading-tight text-white">My Status</div>
                <div className="text-[10.5px] leading-tight text-white/70">Just now</div>
              </div>
            </div>

            {mode === "text" ? (
              <p className={cn("max-w-full break-words text-[20px] leading-snug text-white", activeFont.className)}>
                {text.trim() || "Your status preview…"}
              </p>
            ) : previewUrl ? (
              file?.type.startsWith("video/") ? (
                <video src={previewUrl} className="max-h-full max-w-full rounded-lg object-contain" muted controls />
              ) : (
                <img src={previewUrl} alt="Status preview" className="max-h-full max-w-full rounded-lg object-contain" />
              )
            ) : (
              <div className="text-[13px] text-white/40">No media selected</div>
            )}

            {mode === "image" && caption.trim() ? (
              <div className="absolute bottom-4 left-3 right-3 rounded-lg bg-black/65 px-3 py-2 text-[12.5px] text-white backdrop-blur-sm">
                {caption.trim()}
              </div>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}
