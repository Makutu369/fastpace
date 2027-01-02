import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Item } from "@/components/ui/item";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ChevronRight, Plus, Smartphone, RefreshCw, ScanLine } from "lucide-react";
import { useMe } from "./shell";
import { api, displayPhone, useResource, type Account } from "./data";
import { Field, Heading, Problem, Loading, Empty, Modal, State, useAction } from "./ui";
import { useNumbers } from "./contacts";
export function Accounts() {
  const { accounts, q } = useNumbers(),
    me = useMe(),
    navigate = useNavigate();
  const [adding, add] = useState(false),
    a = useAction();
  return (
    <>
      <Heading
        title="WhatsApp numbers"
        sub={accounts.length + " of " + me.plan.limits.maxAccounts + " numbers linked."}
      >
        {me.role !== "member" && (
          <Button onClick={() => add(true)}>
            <Plus />
            Add number
          </Button>
        )}
      </Heading>
      <Card className="panel">
        <Problem error={q.error} retry={q.refetch} />
        {q.isPending ? (
          <Loading />
        ) : !accounts.length && !q.error ? (
          <Empty>Add a number and scan its QR code to connect.</Empty>
        ) : (
          accounts.map((n) => (
            <Item asChild key={n.id}>
              <Link className="entry" to="/app/accounts/$id" params={{ id: n.id }}>
                <Smartphone />
                <div className="rowText">
                  <strong>{n.label}</strong>
                  <small>{displayPhone(n.phone) || "Awaiting pairing"}</small>
                </div>
                <State value={n.status} />
                <ChevronRight />
              </Link>
            </Item>
          ))
        )}
      </Card>
      {adding && (
        <Modal title="Add a WhatsApp number" close={() => add(false)}>
          {import.meta.env.DEV && (
            <Alert>
              <AlertDescription>
                <div>
                  This is a development preview. To link a real phone,{" "}
                  <a href="https://pacesend-web.brightdreamfuture6.workers.dev/app/accounts">
                    open Numbers in your live workspace
                  </a>
                  .
                </div>
              </AlertDescription>
            </Alert>
          )}
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const body = Object.fromEntries(new FormData(e.currentTarget));
              void a.run(async () => {
                const { account } = await api<{ account: Account }>("/accounts", { body });
                await navigate({ to: "/app/accounts/$id", params: { id: account.id } });
              });
            }}
          >
            <Field title="Label">
              <Input name="label" placeholder="Studio phone" minLength={2} maxLength={80} required />
            </Field>
            <Field title="Phone number (optional)">
              <Input type="tel" name="phone" placeholder="+233…" />
            </Field>
            {a.feedback}
            <Button disabled={a.busy}>Add number</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
export function NumberDetail() {
  const { id } = useParams({ from: "/app/accounts/$id" }),
    base = "/accounts/" + id;
  const q = useResource<{ account: Account }>(base),
    a = useAction(),
    me = useMe(),
    nav = useNavigate();
  const [pairing, pair] = useState(false),
    [qr, show] = useState(""),
    [error, fail] = useState<unknown>();
  useEffect(() => {
    if (!pairing) return;
    const controller = new AbortController(),
      signal = controller.signal;
    let timer: number;
    const start = Date.now();
    async function poll() {
      try {
        const result = await api<{ alreadyConnected: boolean; qr?: { code?: string }; account: Account }>(
          base + "/pair/qr",
          { method: "POST", signal },
        );
        if (signal.aborted) return;
        if (result.alreadyConnected || result.account.status === "connected") {
          pair(false);
          void q.refetch();
          return;
        }
        if (result.qr?.code) {
          const { toDataURL } = await import("qrcode");
          const url = await toDataURL(result.qr.code, { margin: 3, width: 290 });
          if (!signal.aborted) show(url);
        }
        if (signal.aborted) return;
        if (Date.now() - start > 120000) throw Error("QR code expired. Close this dialog and try again.");
        timer = window.setTimeout(poll, 5000);
      } catch (e) {
        if (!signal.aborted) {
          fail(e);
          show("");
        }
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pairing, base]);
  const n = q.data?.account;
  if (!n) return q.error ? <Problem error={q.error} retry={q.refetch} /> : <Loading />;
  const manager = me.role !== "member";
  async function act(action: string) {
    if (
      ["disconnect", "pause", "archive"].includes(action) &&
      !(await a.confirm(
        action === "archive"
          ? "Archive " + n?.label + " and cancel all its pending deliveries?"
          : action + " " + n?.label + "? This affects pending deliveries.",
      ))
    )
      return;
    void a.run(async () => {
      if (action === "archive") {
        await api(base, { method: "DELETE" });
        await nav({ to: "/app/accounts" });
      } else await api(base + "/" + action, { method: "POST" });
    }, "Number updated.");
  }
  return (
    <>
      <Heading title={n.label} sub={displayPhone(n.phone) || "WhatsApp number"}>
        <Link to="/app/accounts">All numbers →</Link>
      </Heading>
      {a.feedback}
      <div className="split">
        <Card className="pad stack">
          <div className="row">
            <h2>Connection</h2>
            <State value={n.status} />
          </div>
          {n.lastError && <p>{n.lastError}</p>}
          <div className="inlineItems wrapline">
            <Button variant="outline" disabled={a.busy} onClick={() => act("refresh")}>
              <RefreshCw />
              Refresh
            </Button>
            {manager && (
              <>
                {n.status !== "connected" && n.status !== "paused" && (
                  <>
                    <Button
                      onClick={() => {
                        show("");
                        fail(null);
                        pair(true);
                      }}
                    >
                      <ScanLine />
                      Link by QR
                    </Button>
                    <Button variant="outline" disabled={a.busy} onClick={() => act("reconnect")}>
                      Reconnect
                    </Button>
                  </>
                )}
                {["connected", "paused"].includes(n.status) && (
                  <Button
                    variant="outline"
                    disabled={a.busy}
                    onClick={() => act(n.status === "paused" ? "resume" : "pause")}
                  >
                    {n.status === "paused" ? "Resume" : "Pause"}
                  </Button>
                )}
                <Button variant="outline" disabled={a.busy} onClick={() => act("disconnect")}>
                  Disconnect
                </Button>
              </>
            )}
          </div>
        </Card>
        {manager && (
          <Card className="gap-0 py-0" key={n.updatedAt}>
            <form
              className="pad stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void a.run(
                  () =>
                    api(base, {
                      method: "PATCH",
                      body: { label: f.get("label"), pacingSeconds: Number(f.get("pace")) },
                    }),
                  "Settings saved.",
                );
              }}
            >
              <h2>Number settings</h2>
              <Field title="Label">
                <Input name="label" required minLength={2} maxLength={80} defaultValue={n.label} />
              </Field>
              <Field title="Seconds between messages">
                <Input type="number" required min={0} max={300} name="pace" defaultValue={n.pacingSeconds} />
              </Field>
              <div className="row">
                <Button disabled={a.busy}>Save</Button>
                <Button variant="destructive" type="button" disabled={a.busy} onClick={() => act("archive")}>
                  Archive number
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
      {pairing && (
        <Modal
          title="Link WhatsApp"
          close={() => {
            pair(false);
            void q.refetch();
          }}
        >
          <p>Open WhatsApp on your phone. Go to Linked devices, tap Link a device and scan this code.</p>
          {error ? (
            <Problem error={error} />
          ) : qr ? (
            <img className="qr" src={qr} alt="Scan with WhatsApp" />
          ) : (
            <Loading />
          )}
        </Modal>
      )}
    </>
  );
}
