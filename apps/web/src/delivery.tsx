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
        <a href={"/app/schedule" + (status ? "?target=status" : "")} className="btn primary">
          <Plus />
          {status ? "New Status" : "New post"}
        </a>
      </Heading>
      <div className="tools">
        <div className="tabs">
          {Object.entries(filters).map(([key, name]) => (
            <button
              key={key}
              aria-pressed={key === tab}
              onClick={() => {
                change(key);
                setPage(0);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="flex">
          <select
            aria-label="Number"
            value={accountId}
            onChange={(e) => {
              setAccount(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All numbers</option>
            {data?.accounts.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <button aria-label="Refresh" onClick={() => q.refetch()}>
            <RefreshCw className={q.isFetching ? "spin" : ""} />
          </button>
        </div>
      </div>
      {highlight && <Problem error={found.error} />}
      <section className="panel">
        <Problem error={q.error} retry={q.refetch} />
        {q.isPending ? (
          <Loading />
        ) : q.data?.items.length === 0 ? (
          <Empty>
            No {status ? "Status posts" : "messages"} here yet.
            <Link to="/app/schedule" className="btn">
              Create a post
            </Link>
          </Empty>
        ) : (
          q.data?.items.map((x) => {
            const recipient =
              "toPhone" in x ? x.contactName || displayPhone(x.toPhone) : x.accountLabel || "Status";
            return (
              <button className="entry" key={x.id} onClick={() => select(x)}>
                {"toPhone" in x ? (
                  <Avatar account={x.accountId} to={x.toPhone} name={recipient} />
                ) : (
                  <span
                    className="avatar ring"
                    style={{ background: x.statusMeta?.backgroundColor || undefined }}
                  >
                    {x.mediaKind?.slice(0, 1) || "S"}
                  </span>
                )}
                <div className="grow">
                  <strong>{recipient}</strong>
                  <small>{x.body || x.mediaFilename || x.mediaKind}</small>
                </div>
                <small>{formatScheduleTime(x.sentAt || x.scheduledFor, tz)}</small>
                <State value={x.status} />
                <ChevronRight />
              </button>
            );
          })
        )}
        <Pager total={q.data?.total || 0} page={page} set={setPage} />
      </section>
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
  function command(label: string, suffix: string) {
    if (confirm(label + "?"))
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
      {x.failureReason && <div className="notice warn">{x.failureReason}</div>}
      {x.status === "unknown" && (
        <p>Check WhatsApp before sending again. Delivery could not be confirmed.</p>
      )}
      {media && (
        <button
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
        </button>
      )}
      {pending ? (
        <>
          <Field title="Message">
            <textarea rows={5} value={text} onChange={(e) => write(e.target.value)} />
          </Field>
          <Field title={"Send time · " + tz}>
            <input type="datetime-local" value={when} onChange={(e) => set(e.target.value)} />
          </Field>
          <button
            disabled={a.busy}
            className="primary"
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
          </button>
          <div className="flex wrapline">
            <button disabled={a.busy} onClick={() => command("Send saved version now", "/send-now")}>
              Send now
            </button>
            <button disabled={a.busy} onClick={() => command("Cancel delivery", "/cancel")}>
              Cancel delivery
            </button>
            <button className="danger" disabled={a.busy} onClick={() => command("Delete permanently", "")}>
              Delete
            </button>
          </div>
        </>
      ) : (
        <div className="message">{x.body}</div>
      )}
      {x.status === "failed" && x.jobOutcome === "not_sent" && (
        <button disabled={a.busy} onClick={() => command("Retry delivery", "/retry")}>
          Retry delivery
        </button>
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
        <input
          type="search"
          placeholder="Search messages or numbers"
          aria-label="Search messages"
          value={search}
          onChange={(e) => {
            set(0);
            change(e.target.value);
          }}
        />
        <select
          aria-label="Direction"
          value={direction}
          onChange={(e) => {
            set(0);
            choose(e.target.value);
          }}
        >
          <option value="">Both directions</option>
          <option value="inbound">Inbound</option>
          <option value="outbound">Outbound</option>
        </select>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => {
            set(0);
            filter(e.target.value);
          }}
        >
          <option value="">All states</option>
          <option value="delivered,read">Delivered or read</option>
          {["sent", "delivered", "read", "failed"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Number"
          value={id}
          onChange={(e) => {
            set(0);
            pick(e.target.value);
          }}
        >
          <option value="">All numbers</option>
          {numbers.data?.accounts.map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </select>
      </div>
      <div className="panel">
        <Problem error={q.error} retry={q.refetch} />
        {q.isPending ? (
          <Loading />
        ) : q.data?.messages.length === 0 ? (
          <Empty>No messages found</Empty>
        ) : (
          q.data?.messages.map((m) => (
            <button className="entry" key={m.id} onClick={() => select(m)}>
              {m.direction === "inbound" ? <ArrowDownLeft /> : <ArrowUpRight />}
              <div className="grow">
                <strong>{displayPhone(m.direction === "inbound" ? m.fromPhone : m.toPhone)}</strong>
                <small>{m.body || m.kind}</small>
              </div>
              <small>{formatScheduleTime(m.createdAt, tz)}</small>
              <State value={m.status} />
            </button>
          ))
        )}
        <Pager page={page} set={set} total={q.data?.total || 0} />
      </div>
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
