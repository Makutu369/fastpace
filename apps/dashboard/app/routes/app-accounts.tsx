import * as React from "react";
import { Link, useNavigate } from "react-router";
import {
  ArrowRight,
  Clock3,
  Info,
  PauseCircle,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { api, errorCode, errorMessage } from "~/lib/api";
import type { Account } from "~/lib/types";
import { useWorkspace } from "~/lib/workspace";
import { displayPhone, formatTimeAgo, previewPhone } from "~/lib/format";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  StatusBadge,
  buttonClasses,
} from "~/components/ui";
import { LoadError } from "~/components/app-bits";
import { useToast } from "~/components/Toast";
import { cn, formatNumber } from "~/lib/utils";

export function meta() {
  return [{ title: "WhatsApp numbers — Fastpace" }];
}

export default function AccountsPage() {
  const { me, refresh } = useWorkspace();
  const toast = useToast();
  const navigate = useNavigate();
  const [accounts, setAccounts] = React.useState<Account[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async (mode: "initial" | "manual" = "initial") => {
    if (mode === "initial") setError(null);
    if (mode === "manual") setRefreshing(true);
    try {
      const res = await api<{ accounts: Account[] }>("/accounts");
      setAccounts(res.accounts);
      setError(null);
    } catch (err) {
      if (mode !== "manual") setError(errorMessage(err, "Couldn't load your WhatsApp numbers."));
      else toast.error(errorMessage(err, "Couldn't refresh your numbers."));
    } finally {
      if (mode === "manual") setRefreshing(false);
    }
  }, [toast]);

  React.useEffect(() => {
    void load("initial");
  }, [load]);

  const canManage = me.role === "owner" || me.role === "admin";
  const maxAccounts = me.plan.limits.maxAccounts;
  const atLimit = me.usage.accounts >= maxAccounts;

  async function refreshStatus(account: Account) {
    setBusyId(account.id);
    try {
      const res = await api<{ account: Account }>(`/accounts/${account.id}/refresh`, { method: "POST" });
      setAccounts((prev) => (prev ? prev.map((a) => (a.id === res.account.id ? res.account : a)) : prev));
      void refresh();
      toast.success(`${res.account.label} is ${res.account.status.replace(/_/g, " ")}.`);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't check the connection status."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="WhatsApp numbers"
        title="Your WhatsApp numbers"
        description="Link your business numbers by scanning a QR code with WhatsApp — just like WhatsApp Web. Messages send from your own number, with pacing and opt-out protection built in."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load("manual")} loading={refreshing}>
              {!refreshing ? <RefreshCw className="size-4" /> : null}
              Refresh
            </Button>
            {canManage ? (
              <Button onClick={() => setAddOpen(true)} disabled={atLimit}>
                <Plus className="size-4" strokeWidth={2.4} /> Add a number
              </Button>
            ) : null}
          </>
        }
      />

      {atLimit && canManage ? (
        <Alert
          tone="info"
          title={`Your ${me.plan.name} plan includes ${formatNumber(maxAccounts)} WhatsApp number${maxAccounts === 1 ? "" : "s"}`}
          action={
            <Link to="/app/billing" className={buttonClasses({ variant: "secondary", size: "sm", className: "border-[#c9dcfa] bg-white/70 text-[#153f86]" })}>
              View plans
            </Link>
          }
        >
          Upgrade to connect more numbers, or archive one you no longer use.
        </Alert>
      ) : null}

      {!canManage ? (
        <Alert tone="info" title="You have view-only access to numbers">
          Ask the workspace owner or an admin if you need to connect, pause or change a WhatsApp number.
        </Alert>
      ) : null}

      {accounts === null && !error ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-[236px]" />
          ))}
        </div>
      ) : error && !accounts ? (
        <LoadError message={error} onRetry={() => void load("initial")} />
      ) : accounts && accounts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Smartphone className="size-5" />}
            title="Connect your WhatsApp number"
            description="Add your business number, then scan the QR code with WhatsApp on your phone. It takes about a minute. Once connected, you can schedule your first message."
            action={
              canManage ? (
                <Button onClick={() => setAddOpen(true)}>
                  <QrCode className="size-4" /> Add your first number
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : accounts ? (
        <div className="grid gap-5 md:grid-cols-2">
          {accounts.map((a) => (
            <AccountCard
              key={a.id}
              account={a}
              canManage={canManage}
              busy={busyId === a.id}
              onRefresh={() => void refreshStatus(a)}
            />
          ))}
        </div>
      ) : null}

      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-deep">
            <ShieldCheck className="size-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-ink">How we keep your number safe</h2>
            <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-ink-soft">
              <li>• Messages from each number go out one at a time, with a pacing gap you control.</li>
              <li>• If your phone goes offline, the queue pauses right away and picks up when you reconnect.</li>
              <li>• Retries are conservative: anything with an unclear outcome is never sent twice automatically.</li>
              <li>• Anyone who replies STOP (or asks you to stop) is marked opted out and their pending messages are canceled.</li>
            </ul>
          </div>
        </div>
      </Card>

      <AddAccountModal
        open={addOpen}
        country={me.workspace.country || "NG"}
        onClose={() => setAddOpen(false)}
        onCreated={(account) => {
          setAddOpen(false);
          toast.success(`${account.label} was added. Scan the QR code with WhatsApp to connect it.`);
          navigate(`/app/accounts/${account.id}?pair=1`);
        }}
      />
    </div>
  );
}

function AccountCard({
  account,
  canManage,
  busy,
  onRefresh,
}: {
  account: Account;
  canManage: boolean;
  busy: boolean;
  onRefresh: () => void;
}) {
  const connected = account.status === "connected";
  const needsAttention = ["error", "logged_out", "stream_replaced", "temp_banned", "client_outdated", "connect_failure", "disconnected"].includes(
    account.status,
  );
  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex items-start gap-3.5 p-5">
        <span
          className={cn(
            "relative flex size-11 shrink-0 items-center justify-center rounded-2xl",
            connected ? "bg-brand-soft text-brand-deep" : needsAttention ? "bg-danger-soft text-danger" : "bg-paper-deep text-ink-soft",
          )}
        >
          <Smartphone className="size-5" />
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-surface",
              connected ? "bg-wa" : needsAttention ? "bg-danger" : "bg-sun",
            )}
            aria-hidden
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate text-[15px] font-semibold text-ink">{account.label}</h3>
            <StatusBadge status={account.status} kind="account" />
          </div>
          <div className="mt-0.5 text-[13px] text-ink-mute tabular">
            {account.phone ? displayPhone(account.phone) : "No phone number set — you can add it when editing"}
          </div>
        </div>
      </div>

      {account.lastError && !connected ? (
        <div className="mx-5 mb-3 flex items-start gap-2 rounded-xl border border-[#f3c9c4] bg-danger-soft px-3 py-2 text-[12.5px] leading-snug text-[#8f1c13]">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>{account.lastError}</span>
        </div>
      ) : null}
      {account.status === "paused" ? (
        <div className="mx-5 mb-3 flex items-start gap-2 rounded-xl border border-[#f0dcb5] bg-warn-soft px-3 py-2 text-[12.5px] leading-snug text-[#7a4605]">
          <PauseCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{account.lastError || "Sending is paused. Scheduled messages will wait until you resume."}</span>
        </div>
      ) : null}

      <dl className="mx-5 grid grid-cols-3 gap-2 rounded-xl border border-line-soft bg-paper/50 p-3 text-center sm:mx-5">
        <div>
          <dt className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-mute">Pacing</dt>
          <dd className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-ink tabular">
            <Clock3 className="size-3.5 text-ink-mute" /> {account.pacingSeconds}s
          </dd>
        </div>
        <div>
          <dt className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-mute">Last seen</dt>
          <dd className="mt-0.5 truncate text-[13px] font-semibold text-ink">{account.lastSeenAt ? formatTimeAgo(account.lastSeenAt) : "—"}</dd>
        </div>
        <div>
          <dt className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-mute">Connected</dt>
          <dd className="mt-0.5 truncate text-[13px] font-semibold text-ink">{account.connectedAt ? formatTimeAgo(account.connectedAt) : "—"}</dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-wrap items-center gap-2 p-5 pt-4">
        <Link
          to={connected ? `/app/accounts/${account.id}` : `/app/accounts/${account.id}?pair=1`}
          className={buttonClasses({ variant: connected ? "secondary" : "primary", size: "sm", className: "flex-1 sm:flex-none" })}
        >
          {connected ? "Manage" : account.status === "pairing" ? "Continue pairing" : account.status === "unpaired" ? "Connect with QR" : "Fix connection"}
          <ArrowRight className="size-3.5" />
        </Link>
        <Button size="sm" variant="ghost" loading={busy} onClick={onRefresh} className="text-ink-soft">
          {!busy ? <RefreshCw className="size-3.5" /> : null}
          Check status
        </Button>
        {canManage && connected ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-wa">
            <span className="size-1.5 rounded-full bg-wa" aria-hidden /> Live
          </span>
        ) : null}
      </div>
    </Card>
  );
}

function AddAccountModal({
  open,
  country,
  onClose,
  onCreated,
}: {
  open: boolean;
  country: string;
  onClose: () => void;
  onCreated: (account: Account) => void;
}) {
  const [label, setLabel] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setLabel("");
      setPhone("");
      setFormError(null);
      setSaving(false);
    }
  }, [open]);

  const normalized = phone.trim() ? previewPhone(phone, country) : null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (label.trim().length < 2) {
      setFormError("Give this number a name you'll recognise, like “Sales line” or “Shop WhatsApp”.");
      return;
    }
    if (phone.trim() && !normalized) {
      setFormError("That phone number doesn't look right. Check it, or leave it blank and add it later.");
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ account: Account }>("/accounts", {
        method: "POST",
        body: { label: label.trim(), ...(normalized ? { phone: normalized } : {}) },
      });
      onCreated(res.account);
    } catch (err) {
      if (errorCode(err) === "plan_limit_accounts") {
        setFormError(errorMessage(err, "Your plan doesn't include another WhatsApp number."));
      } else if (errorCode(err) === "gateway_not_configured" || errorCode(err) === "gateway_error") {
        setFormError("The WhatsApp gateway isn't reachable right now. Try again in a moment.");
      } else {
        setFormError(errorMessage(err, "Couldn't add this number. Please try again."));
      }
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Add a WhatsApp number"
      description="Give it a name, then scan a QR code with WhatsApp on your phone to link it."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="add-account-form" loading={saving}>
            Add number & show QR
          </Button>
        </>
      }
    >
      <form id="add-account-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Number name" htmlFor="account-label" required hint="Only you see this name. It appears on your queue and receipts.">
          <Input
            id="account-label"
            placeholder="e.g. Sales line, Shop WhatsApp, Bookings"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
            autoFocus
          />
        </Field>
        <Field
          label="Phone number"
          htmlFor="account-phone"
          optional
          hint={
            phone.trim()
              ? normalized
                ? `Will be saved as ${displayPhone(normalized)}`
                : "Keep typing — include the country code if outside your workspace country."
              : "You can add this now or later. WhatsApp confirms the number when you scan the code."
          }
        >
          <Input
            id="account-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder={country === "NG" ? "e.g. 0803 123 4567" : "e.g. +1 555 123 4567"}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        {formError ? (
          <div className="rounded-xl border border-[#f3c9c4] bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium text-[#8f1c13]" role="alert">
            {formError}
          </div>
        ) : null}
        <p className="text-[12px] leading-relaxed text-ink-mute">
          Next step: scan the QR code from WhatsApp → Linked devices → Link a device. Keep your phone online while linked.
        </p>
      </form>
    </Modal>
  );
}
