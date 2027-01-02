import { ScheduleTime } from "./schedule-time";
import { Avatar as Photo, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Item } from "@/components/ui/item";
import { SelectItem } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Choice, ALL, Segments } from "./controls";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, RefreshCw, ArrowUpRight, ArrowDownLeft, ChevronRight } from "lucide-react";
import { useMe } from "./shell";
import { Avatar } from "./avatar";
import {
  api,
  apiBlob,
  useSearchText,
  param,
  useResource,
  buildQuery,
  displayPhone,
  formatScheduleTime,
  utcToZonedInput,
  zonedTimeToUtc,
  type ScheduledItem,
  type StatusItem,
  type MessageRow,
  type Account,
} from "./data";
import { Heading, Modal, Field, Loading, Problem, Empty, State, Pager, useAction } from "./ui";

type Item = ScheduledItem | StatusItem;
export function Queue() {
  return <Deliveries status={false} />;
}
export function Status() {
  return <Deliveries status />;
}
function Deliveries({ status }: { status: boolean }) {
  const tz = useMe().workspace.timezone;
  const filters = status
    ? { all: "All", scheduled: "Scheduled", published: "Published", attention: "Needs attention" }
    : {
        upcoming: "Upcoming",
        attention: "Needs attention",
        sent: "Sent",
        canceled: "Canceled",
        all: "All",
      };
  const [tab, change] = useState(
      param("tab") in filters ? param("tab") : status || param("highlight") ? "all" : "upcoming",
    ),
    [page, setPage] = useState(0),
    [accountId, setAccount] = useState(""),
    [item, select] = useState<Item>(),
    [highlight, setHighlight] = useState(status ? "" : param("highlight"));
  const { data } = useResource<{ accounts: Account[] }>("/accounts");
  const filter = status
    ? { filter: tab === "all" ? "" : tab }
    : tab === "upcoming"
      ? { view: "upcoming" }
      : { status: tab === "attention" ? "failed,unknown" : tab === "all" ? "" : tab };
  const q = useResource<{ items: Item[]; total: number }>(
    (status ? "/statuses" : "/scheduled") +
      buildQuery({ ...filter, accountId, offset: page * 20, limit: 20 }),
    true,
    20000,
  );
  const found = useResource<{ scheduled: ScheduledItem }>(
    "/scheduled/" + encodeURIComponent(highlight),
    !!highlight,
  );
  const detail = item || found.data?.scheduled;
  return (
    <>
      <Heading
        title={status ? "Status" : "Queue"}
        sub={
          status
            ? "Manage scheduled and published WhatsApp updates."
            : "Review scheduled messages and resolve delivery issues."
        }
      >
        <Button asChild>
          <a href={"/app/schedule" + (status ? "?target=status" : "")} className="btn primary">
            <Plus />
            {status ? "New Status" : "New post"}
          </a>
        </Button>
      </Heading>
      <div className="tools">
        <Segments
          label="Delivery status"
          value={tab}
          change={(key) => {
            change(key);
            setPage(0);
          }}
          options={Object.entries(filters)}
        />
        <div className="inlineItems">
          <Choice
            aria-label="Number"
            value={accountId}
            onValueChange={(v) => {
              setAccount(v);
              setPage(0);
            }}
          >
            <SelectItem value={ALL}>All numbers</SelectItem>
            {data?.accounts.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.label}
              </SelectItem>
            ))}
          </Choice>
          <Button variant="outline" aria-label="Refresh" onClick={() => q.refetch()}>
            <RefreshCw className={q.isFetching ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>
      {highlight && <Problem error={found.error} />}
      <Card className="panel">
        <Problem error={q.error} retry={q.refetch} />
        {q.isPending ? (
          <Loading />
        ) : q.data?.items.length === 0 ? (
          <Empty>
            No {status ? "Status posts" : "messages"} here yet.
            <Button asChild variant="outline">
              <Link to="/app/schedule" className="btn">
                Create a post
              </Link>
            </Button>
          </Empty>
        ) : (
          q.data?.items.map((x) => {
            const recipient =
              "toPhone" in x ? x.contactName || displayPhone(x.toPhone) : x.accountLabel || "Status";
            return (
              <Button variant="ghost" className="entry" key={x.id} onClick={() => select(x)}>
                {"toPhone" in x ? (
                  <Avatar account={x.accountId} to={x.toPhone} name={recipient} />
                ) : (
                  <Photo className="ring-2 ring-white">
                    <AvatarFallback
                      className="text-white"
                      style={{ background: x.statusMeta?.backgroundColor || undefined }}
                    >
                      {x.mediaKind?.slice(0, 1) || "S"}
                    </AvatarFallback>
                  </Photo>
                )}
                <div className="rowText">
                  <strong>{recipient}</strong>
                  <small>{x.body || x.mediaFilename || x.mediaKind}</small>
                </div>
                <small>{formatScheduleTime(x.sentAt || x.scheduledFor, tz)}</small>
                <State value={x.status} />
                <ChevronRight />
              </Button>
            );
          })
        )}
        <Pager total={q.data?.total || 0} page={page} set={setPage} />
      </Card>
      {detail && (
        <Details
          item={detail}
          close={() => {
            select(undefined);
            setHighlight("");
            if (highlight) window.history.replaceState(history.state, "", location.pathname);
          }}
        />
      )}
    </>
  );
}
function Details({ item: x, close }: { item: Item; close: () => void }) {
  const a = useAction(),
    tz = useMe().workspace.timezone;
  const pending = ["scheduled", "paused"].includes(x.status),
    base = "/scheduled/" + x.id;
  const [when, set] = useState(utcToZonedInput(new Date(x.scheduledFor), tz)),
    [text, write] = useState(x.body || "");
  const media =
    "hasMedia" in x
      ? x.hasMedia
        ? "/statuses/" + x.id + "/media"
        : ""
      : x.mediaAssetId
        ? "/media/" + x.mediaAssetId + "/download"
        : "";
  async function command(label: string, suffix: string) {
    if (await a.confirm(label + "?"))
      void a.run(async () => {
        await api(base + suffix, { method: suffix ? "POST" : "DELETE" });
        close();
      });
  }
  return (
    <Modal
      title={"toPhone" in x ? x.contactName || displayPhone(x.toPhone) : "WhatsApp Status"}
      close={close}
    >
      <div className="row">
        <p>
          {x.accountLabel} · {formatScheduleTime(x.sentAt || x.scheduledFor, tz)}
        </p>
        <State value={x.status} />
      </div>
      {x.failureReason && (
        <Alert variant="destructive">
          <AlertDescription>
            <div>{x.failureReason}</div>
          </AlertDescription>
        </Alert>
      )}
      {x.status === "unknown" && <p>Check WhatsApp before sending again. Delivery could not be confirmed.</p>}
      {media && (
        <Button
          variant="outline"
          onClick={() =>
            a.run(async () => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(await apiBlob(media));
              link.download = x.mediaFilename || "attachment";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 30000);
            })
          }
        >
          Download {x.mediaFilename || "attachment"}
        </Button>
      )}
      {pending ? (
        <>
          <Field title="Message">
            <Textarea rows={5} value={text} onChange={(e) => write(e.target.value)} />
          </Field>
          <ScheduleTime value={when} onChange={set} zone={tz} />
          <Button
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                const d = zonedTimeToUtc(when, tz);
                if (!d || +d <= Date.now()) throw Error("Choose a future time.");
                await api(base, { method: "PATCH", body: { text, scheduledFor: d.toISOString() } });
                close();
              })
            }
          >
            Save changes
          </Button>
          <div className="inlineItems wrapline">
            <Button
              variant="outline"
              disabled={a.busy}
              onClick={() => command("Send saved version now", "/send-now")}
            >
              Send now
            </Button>
            <Button variant="outline" disabled={a.busy} onClick={() => command("Cancel delivery", "/cancel")}>
              Cancel delivery
            </Button>
            <Button variant="destructive" disabled={a.busy} onClick={() => command("Delete permanently", "")}>
              Delete
            </Button>
          </div>
        </>
      ) : (
        <div className="message">{x.body}</div>
      )}
      {x.status === "failed" && x.jobOutcome === "not_sent" && (
        <Button variant="outline" disabled={a.busy} onClick={() => command("Retry delivery", "/retry")}>
          Retry delivery
        </Button>
      )}
      {a.feedback}
    </Modal>
  );
}

export function History() {
  const [page, set] = useState(0),
    [search, change] = useState(""),
    [direction, choose] = useState(""),
    [id, pick] = useState(""),
    [status, filter] = useState(param("status")),
    [item, select] = useState<MessageRow>();
  const tz = useMe().workspace.timezone;
  const q = useResource<{ messages: MessageRow[]; total: number }>(
    "/messages" +
      buildQuery({
        search: useSearchText(search),
        direction,
        status,
        accountId: id,
        limit: 20,
        offset: page * 20,
      }),
    true,
    30000,
  );
  const numbers = useResource<{ accounts: Account[] }>("/accounts");
  return (
    <>
      <Heading title="History" sub="Sent messages, replies and delivery receipts." />
      <div className="tools">
        <Input
          type="search"
          placeholder="Search messages or numbers"
          aria-label="Search messages"
          value={search}
          onChange={(e) => {
            set(0);
            change(e.target.value);
          }}
        />
        <Choice
          aria-label="Direction"
          value={direction}
          onValueChange={(v) => {
            set(0);
            choose(v);
          }}
        >
          <SelectItem value={ALL}>Both directions</SelectItem>
          <SelectItem value="inbound">Inbound</SelectItem>
          <SelectItem value="outbound">Outbound</SelectItem>
        </Choice>
        <Choice
          aria-label="Status"
          value={status}
          onValueChange={(v) => {
            set(0);
            filter(v);
          }}
        >
          <SelectItem value={ALL}>All states</SelectItem>
          <SelectItem value="delivered,read">Delivered or read</SelectItem>
          {["sent", "delivered", "read", "failed"].map((s) => (
            <SelectItem value={s} key={s}>
              {s}
            </SelectItem>
          ))}
        </Choice>
        <Choice
          aria-label="Number"
          value={id}
          onValueChange={(v) => {
            set(0);
            pick(v);
          }}
        >
          <SelectItem value={ALL}>All numbers</SelectItem>
          {numbers.data?.accounts.map((n) => (
            <SelectItem key={n.id} value={n.id}>
              {n.label}
            </SelectItem>
          ))}
        </Choice>
      </div>
      <Card className="panel">
        <Problem error={q.error} retry={q.refetch} />
        {q.isPending ? (
          <Loading />
        ) : q.data?.messages.length === 0 ? (
          <Empty>No messages found</Empty>
        ) : (
          q.data?.messages.map((m) => (
            <Button variant="ghost" className="entry" key={m.id} onClick={() => select(m)}>
              {m.direction === "inbound" ? <ArrowDownLeft /> : <ArrowUpRight />}
              <div className="rowText">
                <strong>{displayPhone(m.direction === "inbound" ? m.fromPhone : m.toPhone)}</strong>
                <small>{m.body || m.kind}</small>
              </div>
              <small>{formatScheduleTime(m.createdAt, tz)}</small>
              <State value={m.status} />
            </Button>
          ))
        )}
        <Pager page={page} set={set} total={q.data?.total || 0} />
      </Card>
      {item && (
        <Modal title={item.accountLabel || "Message"} close={() => select(undefined)}>
          <div className="message">{item.body || item.kind}</div>
          {item.error && <p>{item.error}</p>}
          {Object.entries({
            Sent: item.sentAt,
            Delivered: item.deliveredAt,
            Read: item.readAt,
            Received: item.receivedAt,
          }).map(
            ([k, v]) =>
              v && (
                <div className="row" key={k}>
                  {k}
                  <span>{formatScheduleTime(v, tz)}</span>
                </div>
              ),
          )}
        </Modal>
      )}
    </>
  );
}
