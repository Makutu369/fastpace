import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Item } from "@/components/ui/item";
import { SelectItem } from "@/components/ui/select";
import { Choice } from "./controls";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus, CheckCheck, Send, Clock3, TriangleAlert, Smartphone } from "lucide-react";
import { displayPhone, formatScheduleTime, useResource, type OverviewResponse } from "./data";
import { Heading, Loading, Problem, Empty, State } from "./ui";
import { Avatar } from "./avatar";
export function Overview() {
  const q = useResource<OverviewResponse>("/overview", true, 30000);
  const [range, setRange] = useState(14);
  if (!q.data) return q.error ? <Problem error={q.error} retry={q.refetch} /> : <Loading />;
  const { counts: c, workspace, upcoming, activity = [], accounts } = q.data;
  const days = activity.slice(-range);
  const stats = [
    ["Sent this month", c.sentThisMonth, Send, "/app/history"],
    ["Delivered", c.delivered, CheckCheck, "/app/history?status=delivered,read"],
    ["In queue", c.upcoming, Clock3, "/app/queue"],
    ["Needs attention", c.failed + c.unknown, TriangleAlert, "/app/queue?tab=attention"],
  ] as const;
  return (
    <>
      <Heading title="Overview" sub="Message activity and upcoming deliveries.">
        <Button asChild>
          <Link className="btn primary mobilePost" to="/app/schedule">
            <Plus />
            New post
          </Link>
        </Button>
      </Heading>
      {!c.connectedAccounts && (
        <Card className="panel onboard">
          <div>
            <span className="eyebrow">Get started</span>
            <h2>{accounts.length ? "Reconnect your WhatsApp number" : "Link your first WhatsApp number"}</h2>
            <p>Scan a QR code with your phone to start scheduling.</p>
            <Button asChild>
              <Link className="btn primary" to="/app/accounts">
                <Smartphone />
                Manage numbers
              </Link>
            </Button>
          </div>
        </Card>
      )}
      <Card className="stats panel">
        {stats.map(([label, value, I, url]) => (
          <a key={label} href={url}>
            <span className="inlineItems">
              <I />
              {label}
            </span>
            <strong>{value.toLocaleString()}</strong>
          </a>
        ))}
      </Card>
      <Card className="pad stack">
        <div className="row">
          <h2>Message activity</h2>
          <Choice
            aria-label="Date range"
            value={range}
            onValueChange={(v) => {
              setRange(+v);
            }}
          >
            {[7, 14, 30].map((n) => (
              <SelectItem key={n} value={String(n)}>
                Last {n} days
              </SelectItem>
            ))}
          </Choice>
        </div>
        <div className="inlineItems legend">
          <i />
          Sent <strong>{days.reduce((n, d) => n + d.sent, 0)}</strong>
          <i />
          Replies <strong>{days.reduce((n, d) => n + d.replies, 0)}</strong>
        </div>
        <div className="relative">
          <ChartContainer
            className="aspect-auto h-52 w-full"
            config={{
              sent: { label: "Sent", color: "#ededed" },
              replies: { label: "Replies", color: "#747474" },
            }}
          >
            <BarChart data={days} accessibilityLayer>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                minTickGap={22}
                tickFormatter={(v) => String(v).slice(5).replace("-", "/")}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="sent" fill="var(--color-sent)" radius={[3, 3, 0, 0]} maxBarSize={32} />
              <Bar dataKey="replies" fill="var(--color-replies)" radius={[3, 3, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ChartContainer>
          {!days.some((d) => d.sent || d.replies) && (
            <p className="pointer-events-none absolute inset-x-0 top-[40%] text-center">
              No activity in this period
            </p>
          )}
        </div>
      </Card>
      <div className="split">
        <Card className="panel">
          <div className="row pad">
            <h2>Up next</h2>
            <Link to="/app/queue">
              Queue <ArrowRight />
            </Link>
          </div>
          {upcoming.items.map((x) => (
            <Item asChild key={x.id}>
              <a className="entry" href={"/app/queue?highlight=" + x.id}>
                <Avatar account={x.accountId} to={x.toPhone} name={x.contactName || x.toPhone} />
                <div className="rowText">
                  <strong>{x.contactName || displayPhone(x.toPhone)}</strong>
                  <small>{x.body || x.mediaFilename}</small>
                </div>
                <small>{formatScheduleTime(x.scheduledFor, workspace.timezone)}</small>
              </a>
            </Item>
          ))}
          {!upcoming.total && (
            <Empty>
              No messages in the queue.
              <Button asChild variant="outline">
                <Link className="btn" to="/app/schedule">
                  Schedule a message
                </Link>
              </Button>
            </Empty>
          )}
        </Card>
        <Card className="panel">
          <div className="row pad">
            <h2>Numbers</h2>
            <Link to="/app/accounts">
              Manage <ArrowRight />
            </Link>
          </div>
          {accounts.map((x) => (
            <Item asChild key={x.id}>
              <Link to="/app/accounts/$id" params={{ id: x.id }} className="entry">
                <Smartphone />
                <div className="rowText">
                  <strong>{x.label}</strong>
                  <small>{displayPhone(x.phone)}</small>
                </div>
                <State value={x.status} />
              </Link>
            </Item>
          ))}
          {!accounts.length && <Empty>No numbers linked</Empty>}
        </Card>
      </div>
    </>
  );
}
