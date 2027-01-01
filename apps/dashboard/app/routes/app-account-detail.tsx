import * as React from "react";
import { Link, useLoaderData, useNavigate, useParams, useSearchParams, type LoaderFunctionArgs } from "react-router";
import QRCode from "qrcode";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Info,
  Loader2,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlink,
} from "lucide-react";
import { api, errorMessage, isAbort } from "~/lib/api";
import { serverApi, ServerApiError } from "~/lib/server-api";
import { getStoredWorkspaceId } from "~/lib/auth";
import { useInterval } from "~/lib/hooks";
import type { Account } from "~/lib/types";
import { useWorkspace } from "~/lib/workspace";
import { accountStatusLabel } from "@fastpace/shared";
import { displayPhone, formatFullDateTime, formatTimeAgo } from "~/lib/format";
import {
  Alert,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  StatusBadge,
} from "~/components/ui";
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "~/components/shadcn/select";
import { DetailRow, LoadError } from "~/components/app-bits";
import { useToast } from "~/components/Toast";
import { cn } from "~/lib/utils";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const id = params.id;
  if (!id) throw new Response("WhatsApp number not found", { status: 404 });
  try {
    const { account } = await serverApi<{ account: Account }>(request, `/accounts/${encodeURIComponent(id)}`);
    return { account, error: null as string | null };
  } catch (err) {
    if (err instanceof ServerApiError) {
      return { account: null, error: err.message };
    }
    throw err;
  }
}

export function shouldRevalidate({
  currentUrl,
  nextUrl,
}: {
  currentUrl: URL;
  nextUrl: URL;
}) {
  // The loader only depends on the account id in the pathname. Query-string
  // changes (such as clearing ?pair=1 after pairing) do not change the number.
  return currentUrl.pathname !== nextUrl.pathname;
}

export function meta() {
  return [{ title: "WhatsApp number — PaceSend" }];
}

type PairPhase = "idle" | "loading" | "waiting" | "success" | "expired" | "error";

interface PairQrEvent {
  event?: string;
  code?: string;
  timestamp?: string;
  message?: string;
}

const PACING_OPTIONS = [0, 3, 5, 10, 15, 30, 60, 120];

export default function AccountDetailPage() {
  const initialData = useLoaderData<typeof loader>();
  const { account: initialAccount } = initialData;
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { me, refresh } = useWorkspace();
  const tz = me.workspace.timezone || "UTC";
  const canManage = me.role === "owner" || me.role === "admin";

  const [account, setAccount] = React.useState<Account | null>(() => initialAccount);
  const [loadError, setLoadError] = React.useState<string | null>(() => initialData.error);
  const [busy, setBusy] = React.useState<string | null>(null);

  // Pairing modal / stream state.
  const [pairOpen, setPairOpen] = React.useState(false);
  const [pairPhase, setPairPhase] = React.useState<PairPhase>("idle");
  const [pairQr, setPairQr] = React.useState<string | null>(null);
  const [pairQrUrl, setPairQrUrl] = React.useState<string | null>(null);
  const [pairError, setPairError] = React.useState<string | null>(null);
  const [pairMessage, setPairMessage] = React.useState<string | null>(null);
  const pairAbortRef = React.useRef<AbortController | null>(null);
  const autoPairRef = React.useRef(false);

  // Editable settings.
  const [label, setLabel] = React.useState(() => initialAccount?.label ?? "");
  const [pacing, setPacing] = React.useState(() => String(initialAccount?.pacingSeconds ?? 0));
  const [settingsError, setSettingsError] = React.useState<string | null>(null);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const loadedInitialData = React.useRef(initialData);

  // Confirm dialogs.
  const [confirmDisconnect, setConfirmDisconnect] = React.useState(false);
  const [confirmArchive, setConfirmArchive] = React.useState(false);

  const load = React.useCallback(async (silent = false) => {
    if (!id) return;
    try {
      const res = await api<{ account: Account }>(`/accounts/${id}`);
      setAccount(res.account);
      setLoadError(null);
      if (!silent) {
        setLabel(res.account.label);
        setPacing(String(res.account.pacingSeconds));
      }
    } catch (err) {
      if (isAbort(err) || silent) return;
      setLoadError(errorMessage(err, "Couldn't load this WhatsApp number."));
    }
  }, [id]);

  // The route loader ships the account on SSR and on navigation; refresh local
  // state when the loader resolves for a different number.
  React.useEffect(() => {
    if (loadedInitialData.current === initialData) return;
    loadedInitialData.current = initialData;
    setAccount(initialData.account);
    setLoadError(initialData.error);
    if (initialData.account) {
      setLabel(initialData.account.label);
      setPacing(String(initialData.account.pacingSeconds));
    }
  }, [initialData]);

  // Stop any QR stream when leaving the page.
  React.useEffect(() => {
    return () => {
      pairAbortRef.current?.abort();
      pairAbortRef.current = null;
    };
  }, []);

  // Build the scannable QR image whenever the gateway hands us a new code.
  React.useEffect(() => {
    if (!pairQr) {
      setPairQrUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(pairQr, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 340,
      color: { dark: "#15231c", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setPairQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPairQrUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pairQr]);

  // While waiting for a scan, poll the account in case a webhook lands first.
  useInterval(() => {
    if (!pairOpen || pairPhase !== "waiting" || !id) return;
    api<{ account: Account }>(`/accounts/${id}`)
      .then((res) => {
        setAccount(res.account);
        if (res.account.status === "connected") {
          pairAbortRef.current?.abort();
          pairAbortRef.current = null;
          setPairPhase("success");
          setPairMessage("Your WhatsApp number is connected and ready to send.");
          void refresh();
        }
      })
      .catch(() => {
        // Polling is best-effort; the QR stream remains the primary signal.
      });
  }, 3000);

  const handleConnected = React.useCallback(async () => {
    pairAbortRef.current?.abort();
    pairAbortRef.current = null;
    setPairPhase("success");
    setPairMessage("Your WhatsApp number is connected and ready to send.");
    await load(true);
    void refresh();
  }, [load, refresh]);

  const startPairing = React.useCallback(async () => {
    if (!id) return;
    pairAbortRef.current?.abort();
    const controller = new AbortController();
    pairAbortRef.current = controller;
    setPairOpen(true);
    setPairPhase("loading");
    setPairError(null);
    setPairMessage(null);
    setPairQr(null);
    try {
      const res = await api<{ alreadyConnected: boolean; qr: PairQrEvent | null; account: Account }>(`/accounts/${id}/pair/qr`, {
        method: "POST",
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.account) setAccount(res.account);
      if (res.alreadyConnected || res.qr?.event === "success" || res.qr?.event === "connected") {
        await handleConnected();
        return;
      }
      if (res.qr?.code) setPairQr(res.qr.code);
      setPairPhase("waiting");

      const headers: Record<string, string> = { Accept: "text/event-stream" };
      const ws = getStoredWorkspaceId();
      if (ws) headers["X-Workspace-Id"] = ws;
      const streamRes = await fetch(`/api/v1/accounts/${encodeURIComponent(id)}/pair/qr/stream`, {
        headers,
        credentials: "include",
        signal: controller.signal,
      });
      if (!streamRes.ok || !streamRes.body) {
        let message = `Couldn't open the QR stream (${streamRes.status}).`;
        try {
          const data = (await streamRes.json()) as { error?: string; message?: string };
          if (data?.error || data?.message) message = data.error || data.message || message;
        } catch {
          // ignore parse errors
        }
        throw new Error(message);
      }

      const reader = streamRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let sawSuccess = false;
      let sawTimeout = false;

      const handleBlock = (block: string) => {
        const data = block
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!data) return;
        let evt: PairQrEvent;
        try {
          evt = JSON.parse(data) as PairQrEvent;
        } catch {
          return;
        }
        if (evt.event === "code" && typeof evt.code === "string") {
          setPairQr(evt.code);
          setPairPhase("waiting");
        } else if (evt.event === "success" || evt.event === "connected") {
          sawSuccess = true;
        } else if (evt.event === "timeout") {
          sawTimeout = true;
        }
      };

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let sep = buffer.indexOf("\n\n");
        while (sep !== -1) {
          handleBlock(buffer.slice(0, sep));
          buffer = buffer.slice(sep + 2);
          sep = buffer.indexOf("\n\n");
        }
      }

      if (controller.signal.aborted) return;
      if (sawSuccess) {
        await handleConnected();
      } else if (sawTimeout) {
        setPairPhase("expired");
        setPairMessage("That QR code expired before it was scanned. Generate a fresh code to try again.");
      } else {
        setPairPhase("expired");
        setPairMessage("The QR code session ended. Generate a fresh code if you still need to link this phone.");
      }
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) return;
      setPairPhase("error");
      setPairError(errorMessage(err, "Couldn't start pairing right now. Please try again."));
    }
  }, [id, handleConnected]);

  // Deep link from the numbers page: /app/accounts/:id?pair=1 starts pairing once.
  React.useEffect(() => {
    if (!account || !canManage) return;
    if (searchParams.get("pair") === "1" && account.status !== "connected" && !autoPairRef.current) {
      autoPairRef.current = true;
      void startPairing();
    }
  }, [account, canManage, searchParams, startPairing]);

  function closePairing() {
    pairAbortRef.current?.abort();
    pairAbortRef.current = null;
    setPairOpen(false);
    setPairPhase("idle");
    setPairQr(null);
    setPairQrUrl(null);
    setPairError(null);
    setPairMessage(null);
    if (searchParams.get("pair")) {
      const next = new URLSearchParams(searchParams);
      next.delete("pair");
      setSearchParams(next, { replace: true });
    }
  }

  async function runAction(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  async function refreshStatus() {
    await runAction("refresh", async () => {
      try {
        const res = await api<{ account: Account; resumed?: number; expired?: number }>(`/accounts/${id}/refresh`, { method: "POST" });
        setAccount(res.account);
        void refresh();
        const extra = res.resumed ? ` ${res.resumed} paused message${res.resumed === 1 ? "" : "s"} resumed.` : "";
        toast.success(`${res.account.label} is ${accountStatusLabel(res.account.status).toLowerCase()}.${extra}`);
      } catch (err) {
        toast.error(errorMessage(err, "Couldn't check the connection status."));
      }
    });
  }

  async function reconnect() {
    await runAction("reconnect", async () => {
      try {
        const res = await api<{ account: Account; resumed?: number; expired?: number }>(`/accounts/${id}/reconnect`, { method: "POST" });
        setAccount(res.account);
        void refresh();
        if (res.account.status === "connected") {
          const extra = res.resumed ? ` ${res.resumed} paused message${res.resumed === 1 ? "" : "s"} resumed.` : "";
          toast.success(`Reconnected.${extra}`);
        } else {
          toast.info("Your phone didn't reconnect automatically. Scan the QR code to link it again.");
        }
      } catch (err) {
        toast.error(errorMessage(err, "Couldn't reconnect right now."));
      }
    });
  }

  async function disconnect() {
    await runAction("disconnect", async () => {
      try {
        const res = await api<{ account: Account; paused?: number }>(`/accounts/${id}/disconnect`, { method: "POST" });
        setAccount(res.account);
        setConfirmDisconnect(false);
        void refresh();
        const extra = res.paused ? ` ${res.paused} pending message${res.paused === 1 ? "" : "s"} paused — reconnect within 10 minutes to resume them.` : "";
        toast.success(`Number disconnected.${extra}`);
      } catch (err) {
        toast.error(errorMessage(err, "Couldn't disconnect this number."));
      }
    });
  }

  async function pauseSending() {
    await runAction("pause", async () => {
      try {
        const res = await api<{ account: Account; paused?: number }>(`/accounts/${id}/pause`, { method: "POST" });
        setAccount(res.account);
        void refresh();
        const extra = res.paused ? ` ${res.paused} pending message${res.paused === 1 ? " was" : "s were"} paused.` : "";
        toast.success(`Sending paused.${extra}`);
      } catch (err) {
        toast.error(errorMessage(err, "Couldn't pause sending."));
      }
    });
  }

  async function resumeSending() {
    await runAction("resume", async () => {
      try {
        const res = await api<{ resumed: number; expired: number }>(`/accounts/${id}/resume`, { method: "POST" });
        await load(true);
        void refresh();
        const bits: string[] = [];
        if (res.resumed) bits.push(`${res.resumed} message${res.resumed === 1 ? "" : "s"} resumed`);
        if (res.expired) bits.push(`${res.expired} expired and were marked not sent`);
        toast.success(bits.length ? `Sending resumed — ${bits.join(", ")}.` : "Sending resumed.");
      } catch (err) {
        toast.error(errorMessage(err, "Couldn't resume sending."));
      }
    });
  }

  async function archive() {
    await runAction("archive", async () => {
      try {
        await api<{ ok: boolean }>(`/accounts/${id}`, { method: "DELETE" });
        setConfirmArchive(false);
        toast.success("Number removed. Pending messages for it were canceled.");
        void refresh();
        navigate("/app/accounts");
      } catch (err) {
        toast.error(errorMessage(err, "Couldn't remove this number."));
      }
    });
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsError(null);
    const trimmed = label.trim();
    const pacingNumber = Number(pacing);
    if (trimmed.length < 2) {
      setSettingsError("Give this number a name of at least 2 characters.");
      return;
    }
    if (!Number.isInteger(pacingNumber) || pacingNumber < 0 || pacingNumber > 300) {
      setSettingsError("Pick a gap between 0 and 300 seconds.");
      return;
    }
    setSavingSettings(true);
    try {
      const res = await api<{ account: Account }>(`/accounts/${id}`, {
        method: "PATCH",
        body: { label: trimmed, pacingSeconds: pacingNumber },
      });
      setAccount(res.account);
      setLabel(res.account.label);
      setPacing(String(res.account.pacingSeconds));
      toast.success("Number settings saved.");
    } catch (err) {
      setSettingsError(errorMessage(err, "Couldn't save these settings."));
    } finally {
      setSavingSettings(false);
    }
  }

  if (!account) {
    return (
      <div className="space-y-4">
        <BackLink />
        <LoadError message={loadError || "WhatsApp number not found."} onRetry={() => void load()} />
      </div>
    );
  }

  const connected = account.status === "connected";
  const manuallyPaused = account.status === "paused" && account.lastError === "Sending paused by you";
  const paused = account.status === "paused";
  const pairing = account.status === "pairing";
  const pacingOptions = PACING_OPTIONS.includes(account.pacingSeconds)
    ? PACING_OPTIONS
    : [...PACING_OPTIONS, account.pacingSeconds].sort((a, b) => a - b);
  const hasUnsavedSettings = label.trim() !== account.label || Number(pacing) !== account.pacingSeconds;

  return (
    <div className="space-y-6">
      <BackLink />

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {account.label}
            <StatusBadge status={account.status} kind="account" className="translate-y-0.5 text-[14px]" />
          </span>
        }
        description={
          account.phone
            ? `${displayPhone(account.phone)} · ${account.pacingSeconds}-second gap between messages`
            : `${account.pacingSeconds}-second gap between messages`
        }
        actions={
          <Button variant="secondary" onClick={() => void refreshStatus()} loading={busy === "refresh"} disabled={!!busy}>
            {busy !== "refresh" ? <RefreshCw className="size-4" /> : null}
            Check status
          </Button>
        }
      />

      {!canManage ? (
        <Alert tone="info" title="View-only access">
          Only workspace owners and admins can connect, pause or change this number.
        </Alert>
      ) : null}

      {manuallyPaused ? (
        <Alert
          tone="warn"
          title="Sending is paused for this number"
          action={
            canManage ? (
              <Button size="sm" variant="secondary" onClick={() => void resumeSending()} loading={busy === "resume"} disabled={!!busy} className="border-warn/30 bg-white/[0.06] text-[#fde68a]">
                {busy !== "resume" ? <PlayCircle className="size-3.5" /> : null}
                Resume sending
              </Button>
            ) : null
          }
        >
          Your WhatsApp link is still active, but PaceSend isn&apos;t sending anything from this number. Pending messages wait safely until you resume.
        </Alert>
      ) : null}

      {!connected && !paused && !pairing && account.lastError ? (
        <Alert tone="danger" title={`${accountStatusLabel(account.status)}: ${account.lastError}`}>
          {account.status === "logged_out" || account.status === "disconnected" || account.status === "unpaired"
            ? "Scan the QR code to link this phone again. Any pending messages will resume when it reconnects."
            : "You can try reconnecting, or scan a fresh QR code to link this phone again."}
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0 space-y-5">
          {/* Connection card */}
          {connected ? (
            <Card className="overflow-hidden">
              <div className="relative bg-brand px-6 py-6 text-white sm:px-7">
                <div className="bg-dots pointer-events-none absolute inset-0 opacity-15" />
                <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lime/15 text-lime">
                      <Smartphone className="size-5" />
                    </span>
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[14px] font-medium text-lime">
                        <CheckCircle2 className="size-4" strokeWidth={2.2} aria-hidden /> Live now
                      </div>
                      <h2 className="mt-1 font-display text-[26px] font-semibold leading-tight tracking-[-0.02em]">
                        Connected and ready to send.
                      </h2>
                      <p className="mt-1 max-w-md text-[15px] leading-relaxed text-white/80">
                        Keep WhatsApp open on your phone and stay connected to the internet. If the phone goes offline, the queue pauses automatically.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-line-soft px-6 py-4 sm:px-7">
                {canManage ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void pauseSending()} loading={busy === "pause"} disabled={!!busy}>
                      {busy !== "pause" ? <PauseCircle className="size-3.5" /> : null}
                      Pause sending
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(true)} disabled={!!busy} className="text-ink-soft hover:text-danger">
                      <Unlink className="size-3.5" /> Disconnect
                    </Button>
                  </>
                ) : null}
                <Link to={`/app/schedule?accountId=${account.id}`} className="ml-auto inline-flex items-center gap-1 text-[14.5px] font-semibold text-brand-bright hover:underline">
                  New post <RotateCcw className="hidden size-3" />
                </Link>
              </div>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <CardHeader
                title={
                  manuallyPaused
                    ? "Sending is paused"
                    : pairing
                      ? "Pairing in progress"
                      : account.status === "unpaired"
                        ? "Link this number with a QR code"
                        : "Reconnect your WhatsApp number"
                }
                description={
                  manuallyPaused
                    ? "Your WhatsApp link is still active. Resume whenever you're ready — nothing is sent while paused."
                    : "Open WhatsApp on your phone, go to Linked devices, and scan the QR code. It works just like WhatsApp Web."
                }
              />
              <div className="space-y-4 px-5 pb-5 sm:px-6 sm:pb-6">
                {account.lastError && !manuallyPaused && account.status !== "paused" && !pairing ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[14.5px] leading-relaxed text-[#fecaca]">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <div>
                      <span className="font-semibold">{accountStatusLabel(account.status)}.</span> {account.lastError}
                    </div>
                  </div>
                ) : null}

                {manuallyPaused ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {canManage ? (
                      <>
                        <Button onClick={() => void resumeSending()} loading={busy === "resume"} disabled={!!busy}>
                          {busy !== "resume" ? <PlayCircle className="size-4" /> : null}
                          Resume sending
                        </Button>
                        <Button variant="secondary" onClick={() => void disconnect()} disabled={!!busy}>
                          <Unlink className="size-4" /> Disconnect
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <ol className="grid gap-2.5 sm:grid-cols-3">
                      {[
                        { n: "1", title: "Open WhatsApp", body: "On the phone that owns this number, tap the ⋮ or ⚙️ menu." },
                        { n: "2", title: "Linked devices", body: "Choose Linked devices, then Link a device." },
                        { n: "3", title: "Scan the code", body: "Point your camera at the QR code and confirm the link." },
                      ].map((step) => (
                        <li key={step.n} className="rounded-xl border border-white/[0.05] bg-paper/50 p-3.5">
                          <span className="flex size-6 items-center justify-center rounded-full bg-white/10 text-[13px] font-bold text-ink-soft">
                            {step.n}
                          </span>
                          <div className="mt-2 text-[15px] font-semibold text-ink">{step.title}</div>
                          <div className="mt-0.5 text-[14px] leading-relaxed text-ink-mute">{step.body}</div>
                        </li>
                      ))}
                    </ol>

                    {canManage ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button onClick={() => void startPairing()} loading={pairPhase === "loading" && pairOpen} disabled={!!busy}>
                          <QrCode className="size-4" /> {pairing ? "Show QR code again" : "Generate QR code"}
                        </Button>
                        <Button variant="secondary" onClick={() => void reconnect()} loading={busy === "reconnect"} disabled={!!busy}>
                          {busy !== "reconnect" ? <RotateCcw className="size-4" /> : null}
                          Try reconnect
                        </Button>
                        {account.status !== "unpaired" ? (
                          <Button variant="ghost" onClick={() => setConfirmDisconnect(true)} disabled={!!busy} className="text-ink-soft hover:text-danger">
                            <Unlink className="size-4" /> Disconnect
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    <p className="text-[14px] leading-relaxed text-ink-mute">
                      Keep your phone online while linked. Messages you schedule while this number is offline pause safely and send once it reconnects.
                    </p>
                  </>
                )}
              </div>
            </Card>
          )}

          {/* Safety card */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ink-mute" />
              <div>
                <h2 className="text-[16px] font-semibold text-ink">How PaceSend protects this number</h2>
                <ul className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-ink-soft">
                  <li>• Messages send one at a time with a {account.pacingSeconds}-second gap between them.</li>
                  <li>• If your phone goes offline, the queue pauses immediately. Reconnect within 10 minutes and it resumes; after that, messages are marked not sent rather than sent late.</li>
                  <li>• We never auto-retry a message whose outcome is unclear, so recipients don&apos;t get duplicates.</li>
                  <li>• Pending messages for anyone who opts out are canceled right away.</li>
                </ul>
              </div>
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="min-w-0 space-y-5">
          <Card className="overflow-hidden">
            <CardHeader title="Number settings" description="How this number appears and how fast it sends." />
            <form onSubmit={saveSettings} className="space-y-4 px-5 pb-5 sm:px-6 sm:pb-6" noValidate>
              <Field label="Display name" htmlFor="account-label">
                <Input
                  id="account-label"
                  value={label}
                  disabled={!canManage || savingSettings}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={80}
                />
              </Field>
              <Field
                label="Gap between messages"
                htmlFor="account-pacing"
                hint="A longer gap looks more natural and lowers the risk of WhatsApp restricting your number. Most people use 5–15 seconds."
              >
                <UiSelect value={pacing} onValueChange={setPacing} disabled={!canManage || savingSettings}>
                  <UiSelectTrigger
                    id="account-pacing"
                    className="h-10 w-full rounded-full px-4 text-[14.5px]"
                  >
                    <UiSelectValue placeholder="Choose a gap" />
                  </UiSelectTrigger>
                  <UiSelectContent>
                    {pacingOptions.map((sec) => (
                      <UiSelectItem key={sec} value={String(sec)}>
                        {sec === 0 ? "No gap (fastest)" : `${sec} second${sec === 1 ? "" : "s"}`}
                      </UiSelectItem>
                    ))}
                  </UiSelectContent>
                </UiSelect>
              </Field>
              {settingsError ? (
                <div className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[14.5px] font-medium text-[#fecaca]" role="alert">
                  {settingsError}
                </div>
              ) : null}
              {canManage ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[14px] text-ink-mute">{hasUnsavedSettings ? "You have unsaved changes." : "All changes saved."}</span>
                  <Button type="submit" size="sm" loading={savingSettings} disabled={!hasUnsavedSettings || savingSettings}>
                    {!savingSettings ? <Save className="size-3.5" /> : null}
                    Save
                  </Button>
                </div>
              ) : null}
            </form>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Connection details" />
            <dl className="border-t border-line-soft px-5 pb-2 pt-2 sm:px-6">
              <DetailRow label="Status">
                <StatusBadge status={account.status} kind="account" />
              </DetailRow>
              <DetailRow label="Phone number">{account.phone ? displayPhone(account.phone) : "Not set"}</DetailRow>
              <DetailRow label="Linked device" mono>
                {account.deviceJid || "—"}
              </DetailRow>
              <DetailRow label="Connected">{account.connectedAt ? formatFullDateTime(account.connectedAt, tz) : "—"}</DetailRow>
              <DetailRow label="Last seen">{account.lastSeenAt ? `${formatTimeAgo(account.lastSeenAt)} · ${formatFullDateTime(account.lastSeenAt, tz)}` : "—"}</DetailRow>
              <DetailRow label="Pacing">{account.pacingSeconds}s between messages</DetailRow>
              <DetailRow label="Last send">{account.lastSentAt ? formatTimeAgo(account.lastSentAt) : "No sends yet"}</DetailRow>
              <DetailRow label="Added">{formatFullDateTime(account.createdAt, tz)}</DetailRow>
            </dl>
          </Card>

          {canManage ? (
            <Card className="border-danger/30 p-5">
              <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
                <Trash2 className="size-4 text-danger" /> Remove this number
              </h2>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-mute">
                Unlinks the phone and cancels every pending message for this number. Your message history stays in History.
              </p>
              <Button variant="danger-soft" size="sm" className="mt-3" onClick={() => setConfirmArchive(true)} disabled={!!busy}>
                <Trash2 className="size-3.5" /> Remove number
              </Button>
            </Card>
          ) : null}
        </div>
      </div>

      {/* Pairing modal */}
      <PairingModal
        open={pairOpen}
        phase={pairPhase}
        qrUrl={pairQrUrl}
        qrRaw={pairQr}
        error={pairError}
        message={pairMessage}
        label={account.label}
        onClose={closePairing}
        onRetry={() => void startPairing()}
        onSchedule={() => {
          closePairing();
          navigate(`/app/schedule?accountId=${account.id}`);
        }}
      />

      <ConfirmDialog
        open={confirmDisconnect}
        onClose={() => (busy ? undefined : setConfirmDisconnect(false))}
        onConfirm={() => void disconnect()}
        title="Disconnect this WhatsApp number?"
        description={
          <>
            The linked phone will be unlinked. Any pending messages pause immediately — reconnect within 10 minutes and they resume automatically; after
            that they&apos;re marked not sent so nothing goes out unexpectedly late. You can link the phone again by scanning a QR code.
          </>
        }
        confirmLabel="Disconnect"
        tone="danger"
        loading={busy === "disconnect"}
      />

      <ConfirmDialog
        open={confirmArchive}
        onClose={() => (busy ? undefined : setConfirmArchive(false))}
        onConfirm={() => void archive()}
        title="Remove this WhatsApp number?"
        description={
          <>
            <span className="font-semibold text-ink">{account.label}</span> will be unlinked and every pending message for it will be canceled. This
            can&apos;t be undone. Your sent message history is kept.
          </>
        }
        confirmLabel="Remove number"
        tone="danger"
        loading={busy === "archive"}
      />
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/app/accounts"
      className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-ink-mute transition hover:text-brand-bright"
    >
      <ArrowLeft className="size-3.5" /> WhatsApp numbers
    </Link>
  );
}

function PairingModal({
  open,
  phase,
  qrUrl,
  qrRaw,
  error,
  message,
  label,
  onClose,
  onRetry,
  onSchedule,
}: {
  open: boolean;
  phase: PairPhase;
  qrUrl: string | null;
  qrRaw: string | null;
  error: string | null;
  message: string | null;
  label: string;
  onClose: () => void;
  onRetry: () => void;
  onSchedule: () => void;
}) {
  // Lock the modal closed only while we're mid-success transition; otherwise allow close.
  const success = phase === "success";
  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6",
        open ? "" : "pointer-events-none opacity-0",
      )}
      style={{ display: open ? undefined : "none" }}
      role="presentation"
    >
      <div className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Link WhatsApp with QR code"
        className="relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-pop animate-pop-in sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-soft px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-ink">
              {success ? "You're connected!" : phase === "expired" ? "QR code expired" : "Link your WhatsApp number"}
            </h2>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-mute">
              {success
                ? `${label} is linked and ready to send.`
                : phase === "expired"
                  ? "QR codes only last a short time — that's a WhatsApp safety feature."
                  : "Scan this code with WhatsApp on your phone to connect " + label + "."}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 size-8 rounded-full p-0 text-ink-mute hover:bg-paper hover:text-ink"
          >
            <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </Button>
        </div>

        <div className="overflow-y-auto px-5 py-6 sm:px-6">
          {success ? (
            <div className="flex flex-col items-center text-center">
              <CheckCircle2 className="size-10 text-lime" />
              <h3 className="mt-4 font-display text-[26px] font-semibold text-ink">Phone linked</h3>
              <p className="mt-1.5 max-w-sm text-[15.5px] leading-relaxed text-ink-soft">
                {message || "Your WhatsApp number is connected and ready to send."} Paused messages resume automatically on the next tick.
              </p>
              <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
                <Button onClick={onSchedule}>New post</Button>
                <Button variant="secondary" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : phase === "loading" ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Loader2 className="size-7 animate-spin text-ink-mute" />
              <div className="text-[16px] font-semibold text-ink">Getting a fresh QR code…</div>
              <p className="max-w-xs text-[14.5px] leading-relaxed text-ink-mute">This usually takes a couple of seconds.</p>
            </div>
          ) : phase === "error" ? (
            <div className="flex flex-col items-center text-center">
              <AlertTriangle className="size-8 text-danger" />
              <h3 className="mt-3 text-[17px] font-semibold text-ink">Couldn&apos;t show a QR code</h3>
              <p className="mt-1 max-w-sm text-[15px] leading-relaxed text-ink-soft">{error || "Something went wrong while starting pairing."}</p>
              <Button className="mt-5" onClick={onRetry}>
                <RefreshCw className="size-4" /> Try again
              </Button>
            </div>
          ) : phase === "expired" ? (
            <div className="flex flex-col items-center text-center">
              <Clock3 className="size-8 text-warn" />
              <h3 className="mt-3 text-[17px] font-semibold text-ink">This code is no longer valid</h3>
              <p className="mt-1 max-w-sm text-[15px] leading-relaxed text-ink-soft">
                {message || "Generate a new QR code and scan it right away with WhatsApp."}
              </p>
              <Button className="mt-5" onClick={onRetry}>
                <QrCode className="size-4" /> Generate a new code
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="relative flex w-full max-w-[320px] items-center justify-center rounded-2xl bg-white p-4 shadow-sm">
                {qrUrl ? (
                  <img src={qrUrl} alt="WhatsApp linking QR code" className="aspect-square w-full rounded-lg" width={288} height={288} />
                ) : (
                  <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-lg bg-paper text-ink-mute">
                    <Loader2 className="size-6 animate-spin text-brand-bright" />
                    <span className="text-[14.5px]">Rendering QR code…</span>
                  </div>
                )}
                {phase === "waiting" ? (
                  <span className="absolute -bottom-2.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink-soft shadow-sm whitespace-nowrap">
                    <Loader2 className="size-3.5 animate-spin text-brand-bright" aria-hidden />
                    Waiting for you to scan…
                  </span>
                ) : null}
              </div>
              {!qrUrl && qrRaw ? (
                <p className="mt-3 break-all rounded-lg bg-paper px-3 py-2 text-center font-mono text-[13px] text-ink-mute">{qrRaw}</p>
              ) : null}
              <ol className="mt-6 w-full max-w-sm space-y-2 text-[15px] leading-relaxed text-ink-soft">
                <li className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12.5px] font-bold text-ink-soft">1</span>
                  Open <span className="font-semibold text-ink">WhatsApp</span> on the phone with this number.
                </li>
                <li className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12.5px] font-bold text-ink-soft">2</span>
                  Tap <span className="font-semibold text-ink">Linked devices</span> → <span className="font-semibold text-ink">Link a device</span>.
                </li>
                <li className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12.5px] font-bold text-ink-soft">3</span>
                  Point your camera at this code. Keep this page open — it updates automatically.
                </li>
              </ol>
              <div className="mt-5 flex w-full flex-wrap items-center justify-center gap-2">
                <Button variant="secondary" size="sm" onClick={onRetry}>
                  <RefreshCw className="size-3.5" /> New code
                </Button>
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Cancel
                </Button>
              </div>
              <p className="mt-4 flex items-center gap-1.5 text-[13.5px] text-ink-mute">
                <Info className="size-3.5" /> Never share this code — anyone who scans it can access the WhatsApp account.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
