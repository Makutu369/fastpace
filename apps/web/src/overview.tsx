import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus, CheckCheck, Send, Clock3, TriangleAlert, Smartphone } from "lucide-react";
import { displayPhone, formatScheduleTime, useResource, type OverviewResponse } from "./data";
import { Heading, Loading, Problem, Empty, State } from "./ui";
import { Avatar } from "./avatar";
export function Overview() {
  const q = useResource<OverviewResponse>("/overview", true, 30000);
  const [range, setRange] = useState(14),
    [hover, setHover] = useState<number>();
  if (!q.data) return q.error ? <Problem error={q.error} retry={q.refetch} /> : <Loading />;
  const { counts: c, workspace, upcoming, activity = [], accounts } = q.data;
  const days = activity.slice(-range);
  const max = Math.max(1, ...days.map((d) => Math.max(d.sent, d.replies)));
  const current = hover === undefined ? undefined : days[hover];
  const stats = [
    ["Sent this month", c.sentThisMonth, Send, "/app/history"],
    ["Delivered", c.delivered, CheckCheck, "/app/history?status=delivered,read"],
    ["In queue", c.upcoming, Clock3, "/app/queue"],
    ["Needs attention", c.failed + c.unknown, TriangleAlert, "/app/queue?tab=attention"],
  ] as const;
  return (
    <>
      <Heading title="Overview" sub="Message activity and upcoming deliveries.">
        <Link className="btn primary mobilePost" to="/app/schedule">
          <Plus />
          New post
        </Link>
      </Heading>
      {!c.connectedAccounts && (
        <div className="panel onboard">
          <div>
            <span className="eyebrow">Get started</span>
            <h2>
              {accounts.length ? "Reconnect your WhatsApp number" : "Link your first WhatsApp number"}
            </h2>
            <p>Scan a QR code with your phone to start scheduling.</p>
            <Link className="btn primary" to="/app/accounts">
              <Smartphone />
              Manage numbers
            </Link>
          </div>
        </div>
      )}
      <div className="stats panel">
        {stats.map(([label, value, I, url]) => (
          <a key={label} href={url}>
            <span className="flex">
              <I />
              {label}
            </span>
            <strong>{value.toLocaleString()}</strong>
          </a>
        ))}
      </div>
      <section className="panel pad stack">
        <div className="row">
          <h2>Message activity</h2>
          <select
            aria-label="Date range"
            value={range}
            onChange={(e) => {
              setRange(+e.target.value);
              setHover(undefined);
            }}
          >
            {[7, 14, 30].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
        </div>
        <div className="flex legend">
          <i />
          Sent <strong>{current?.sent ?? days.reduce((n, d) => n + d.sent, 0)}</strong>
          <i />
          Replies <strong>{current?.replies ?? days.reduce((n, d) => n + d.replies, 0)}</strong>
          <small>{current?.date}</small>
        </div>
        <div className="bars" onMouseLeave={() => setHover(undefined)}>
          {days.map((d, i) => (
            <div
              key={d.date}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(undefined)}
              tabIndex={0}
              aria-label={d.date + ", " + d.sent + " sent, " + d.replies + " replies"}
            >
              <b style={{ height: (d.sent / max) * 95 + "%" }} />
              <b style={{ height: (d.replies / max) * 95 + "%" }} />
              {i % Math.ceil(days.length / 6) === 0 && <small>{d.date.slice(5).replace("-", "/")}</small>}
            </div>
          ))}
          {!days.some((d) => d.sent || d.replies) && <p>No activity in this period</p>}
        </div>
      </section>
      <div className="split">
        <section className="panel">
          <div className="row pad">
            <h2>Up next</h2>
            <Link to="/app/queue">
              Queue <ArrowRight />
            </Link>
          </div>
          {upcoming.items.map((x) => (
            <a key={x.id} className="entry" href={"/app/queue?highlight=" + x.id}>
              <Avatar account={x.accountId} to={x.toPhone} name={x.contactName || x.toPhone} />
              <div className="grow">
                <strong>{x.contactName || displayPhone(x.toPhone)}</strong>
                <small>{x.body || x.mediaFilename}</small>
              </div>
              <small>{formatScheduleTime(x.scheduledFor, workspace.timezone)}</small>
            </a>
          ))}
          {!upcoming.total && (
            <Empty>
              No messages in the queue.
              <Link className="btn" to="/app/schedule">
                Schedule a message
              </Link>
            </Empty>
          )}
        </section>
        <section className="panel">
          <div className="row pad">
            <h2>Numbers</h2>
            <Link to="/app/accounts">
              Manage <ArrowRight />
            </Link>
          </div>
          {accounts.map((x) => (
            <Link to="/app/accounts/$id" params={{ id: x.id }} key={x.id} className="entry">
              <Smartphone />
              <div className="grow">
                <strong>{x.label}</strong>
                <small>{displayPhone(x.phone)}</small>
              </div>
              <State value={x.status} />
            </Link>
          ))}
          {!accounts.length && <Empty>No numbers linked</Empty>}
        </section>
      </div>
    </>
  );
}
