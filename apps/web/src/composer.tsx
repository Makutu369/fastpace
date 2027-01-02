import { ScheduleTime } from "./schedule-time";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelectItem } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { FieldSet } from "@/components/ui/field";
import { Accordion, AccordionItem, AccordionContent, AccordionTrigger } from "@/components/ui/accordion";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Choice, Segments } from "./controls";
import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarClock, Paperclip, Send, X, Check } from "lucide-react";
import { MEDIA_LIMITS, mediaKindFromMime } from "@fastpace/shared";
import {
  computeRepeatDates,
  DEFAULT_REPEAT,
  timeInputToMinutes,
  minutesToTimeInput,
  type RepeatSettings,
} from "../../dashboard/app/lib/repeat";
import { newIdempotencyKey } from "../../dashboard/app/lib/utils";
import {
  param,
  api,
  previewPhone,
  zonedTimeToUtc,
  defaultScheduleLocal,
  quickScheduleLocal,
  formatScheduleTime,
  type MediaAssetInfo,
  type Contact,
} from "./data";
import { useMe } from "./shell";
import { Directory, Numbers, useNumbers, type Person } from "./contacts";
import { Field, Heading, Problem, Loading, Empty, useAction } from "./ui";

type Mode = "Message" | "Group" | "Status";
const colors = ["#11654e", "#315575", "#5f3996", "#942e54", "#23272e", "#ad5429"];
export function Composer() {
  const me = useMe(),
    tz = me.workspace.timezone,
    navigate = useNavigate();
  const { q, accounts, account, change } = useNumbers(param("accountId"));
  const to = param("to"),
    group = to.endsWith("@g.us"),
    contactId = param("contactId");
  const [mode, setMode] = useState<Mode>(
    param("target") === "status" ? "Status" : group ? "Group" : "Message",
  );
  const [people, pick] = useState<Person[]>(to ? [{ to, name: param("name") || to, caption: to }] : []);
  const [source, choose] = useState(mode === "Status" ? "Selected" : mode === "Group" ? "Groups" : "Saved"),
    [manual, enter] = useState(""),
    [text, write] = useState(""),
    [file, attach] = useState<File>(),
    [color, paint] = useState(colors[0]),
    [font, setFont] = useState(0);
  const [when, set] = useState(() => defaultScheduleLocal(tz)),
    [now, immediate] = useState(false),
    [repeat, update] = useState<RepeatSettings>(DEFAULT_REPEAT),
    [extra, time] = useState("");
  const a = useAction(),
    [result, report] = useState(""),
    [progress, tell] = useState(""),
    [preview, show] = useState("");
  const key = useRef({ signature: "", value: "" });
  const status = mode === "Status",
    isGroup = mode === "Group",
    all = status && source === "All contacts";
  const limit = status
    ? me.plan.limits.maxStatusPostsPerMonth
    : isGroup
      ? me.plan.limits.maxGroupPostsPerMonth
      : me.plan.limits.maxMessagesPerMonth;
  const max = status ? 700 : 4096,
    kind = file && mediaKindFromMime(file.type);
  const first = zonedTimeToUtc(when, tz);
  const dates = now ? [new Date()] : first ? computeRepeatDates(first, repeat, undefined, tz) : [];
  useEffect(() => {
    if (!file) {
      show("");
      return;
    }
    const url = URL.createObjectURL(file);
    show(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!contactId || to) return;
    const c = new AbortController();
    async function find() {
      for (let offset = 0; ; offset += 200) {
        const res = await api<{ contacts: Contact[]; total: number }>(
          "/contacts?limit=200&offset=" + offset,
          { signal: c.signal },
        );
        const p = res.contacts.find((x) => x.id === contactId);
        if (p) {
          if (!p.optedOut && !c.signal.aborted)
            pick((list) =>
              list.length ? list : [{ to: p.phone, name: p.name || p.phone, caption: p.phone }],
            );
          break;
        }
        if (offset + 200 >= res.total) break;
      }
    }
    void find().catch(() => {});
    return () => c.abort();
  }, [contactId, to]);
  function toggle(p: Person) {
    pick((old) =>
      old.some((x) => x.to === p.to) ? old.filter((x) => x.to !== p.to) : isGroup ? [p] : [...old, p],
    );
  }
  function switchSource(value: string) {
    choose(value);
    pick([]);
    enter("");
    a.clear();
  }
  function switchMode(m: Mode) {
    if (m === mode) return;
    setMode(m);
    switchSource(m === "Status" ? "Selected" : m === "Group" ? "Groups" : "Saved");
  }
  async function submit() {
    if (!account) throw Error("Select a number.");
    if (now && account.status !== "connected") throw Error("Reconnect this number to send now.");
    if (!text.trim() && !file) throw Error("Write a message or attach a file.");
    if (text.length > max) throw Error("Shorten your message to " + max + " characters.");
    if (file && kind && file.size > MEDIA_LIMITS[kind])
      throw Error("The file exceeds the " + MEDIA_LIMITS[kind] / 1048576 + " MB limit for this format.");
    if (file && status && kind !== "image" && kind !== "video")
      throw Error("Attach an image or video for Status.");
    if (!now && (!dates.length || +dates[0] <= Date.now())) throw Error("Choose a future time.");
    const raw =
      source === "Numbers"
        ? manual
            .split(/[\n,;]+/)
            .map((n) => n.trim())
            .filter(Boolean)
        : people.map((x) => x.to);
    const recipients = [
      ...new Set(
        raw.map((n) => {
          if (isGroup || (status && source === "Selected")) return n;
          if (n.endsWith("@lid"))
            throw Error("This contact has a private WhatsApp ID. Enter their phone number instead.");
          const number = previewPhone(
            n.endsWith("@s.whatsapp.net") ? "+" + n.split("@")[0] : n,
            me.workspace.country,
          );
          if (!number) throw Error("Invalid number: " + n);
          return number;
        }),
      ),
    ];
    if (!all && !recipients.length) throw Error("Choose at least one recipient.");
    const total = (status ? 1 : recipients.length) * dates.length;
    const pendingLimit = me.plan.limits.maxPendingScheduled;
    if (!status && !isGroup && pendingLimit != null && me.usage.pendingScheduled + total > pendingLimit)
      throw Error("There is not enough room in your queue for all these messages.");
    const used = status
      ? me.usage.statusPostsThisMonth
      : isGroup
        ? me.usage.groupPostsThisMonth
        : me.usage.messagesSent + me.usage.pendingScheduled;
    if (limit != null && used + total > limit)
      throw Error("This exceeds your monthly plan allowance. Review Billing before scheduling.");
    if (
      (all || total > 1 || now) &&
      !(await a.confirm(
        (now ? "Send " : "Schedule ") +
          total +
          " " +
          (status ? "Status post" : "message") +
          (total === 1 ? "" : "s") +
          (all ? " to all WhatsApp contacts" : "") +
          "?",
      ))
    )
      return;
    const signature = JSON.stringify([
      account.id,
      mode,
      recipients,
      text,
      file?.name,
      file?.size,
      file?.lastModified,
      now ? "now" : dates,
    ]);
    if (signature !== key.current.signature) key.current = { signature, value: newIdempotencyKey() };
    let completed = 0;
    try {
      let mediaAssetId: string | undefined;
      if (file && kind && !status) {
        const form = new FormData();
        form.set("file", file);
        form.set("kind", kind);
        mediaAssetId = (await api<{ asset: MediaAssetInfo }>("/media", { body: form })).asset.id;
      }
      for (const dt of dates) {
        const scheduledFor = now ? undefined : dt.toISOString();
        if (status) {
          const payload = {
            text: text.trim(),
            backgroundColor: color,
            font,
            recipients: all ? undefined : recipients,
            scheduledFor,
          };
          const form = new FormData();
          if (file) {
            form.set("file", file);
            form.set("caption", payload.text);
            if (!all) form.set("recipients", JSON.stringify(recipients));
            if (scheduledFor) form.set("scheduledFor", scheduledFor);
          }
          await api("/accounts/" + account.id + "/status" + (now ? "" : "/schedule"), {
            body: file ? form : payload,
          });
          tell(++completed + " of " + total);
        } else
          for (const recipient of recipients) {
            await api("/scheduled", {
              body: {
                accountId: account.id,
                to: recipient,
                text: text.trim(),
                mediaAssetId,
                scheduledFor: scheduledFor || new Date(Date.now() + 1000).toISOString(),
                timezone: tz,
                idempotencyKey: key.current.value + "_" + completed,
              },
            });
            tell(++completed + " of " + total);
          }
      }
      await navigate({ to: status ? "/app/status" : "/app/queue" });
    } catch (err) {
      if (
        completed ||
        (status &&
          (!(err instanceof Error && "status" in err) ||
            Number(err.status) === 0 ||
            Number(err.status) >= 500))
      )
        report(completed + " of " + total + " confirmed. Check the queue or Status before trying again.");
      throw err;
    } finally {
      tell("");
    }
  }
  if (q.isPending) return <Loading />;
  if (q.error) return <Problem error={q.error} retry={q.refetch} />;
  if (!account)
    return (
      <Empty>
        Link a WhatsApp number before posting.
        <Button asChild>
          <Link to="/app/accounts" className="btn primary">
            Link number
          </Link>
        </Button>
      </Empty>
    );
  return (
    <>
      <Heading title="New post" sub="Choose who will receive your update and when.">
        <Numbers
          id={account.id}
          accounts={accounts}
          change={(id) => {
            change(id);
            switchSource(source);
          }}
        />
      </Heading>
      <FieldSet className="compose" disabled={a.busy}>
        <Card className="panel pick">
          <div className="pad stack">
            <h2>Recipients</h2>
            <Segments
              label="Post type"
              value={mode}
              change={switchMode}
              options={[
                ["Message", "Message"],
                ["Group", "Group"],
                ["Status", "Status"],
              ]}
            />
            {!isGroup && (
              <Choice aria-label="Audience" value={source} onValueChange={(v) => switchSource(v)}>
                {(status ? ["Selected", "All contacts", "Numbers"] : ["Saved", "WhatsApp", "Numbers"]).map(
                  (v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ),
                )}
              </Choice>
            )}
            {source === "Numbers" ? (
              <Field title="Phone numbers, one per line">
                <Textarea
                  value={manual}
                  onChange={(e) => enter(e.target.value)}
                  rows={6}
                  placeholder="+233…"
                />
              </Field>
            ) : all ? (
              <p>This Status will go to all synced WhatsApp contacts.</p>
            ) : (
              people.length > 0 && (
                <div className="wrapline inlineItems">
                  {people.map((p) => (
                    <Button variant="outline" size="sm" className="chip" key={p.to} onClick={() => toggle(p)}>
                      {p.name}
                      <X />
                    </Button>
                  ))}
                </div>
              )
            )}
          </div>
          {source !== "Numbers" && !all && (
            <Directory
              key={mode + account.id + source}
              account={account}
              source={isGroup ? "Groups" : source === "Saved" ? "Saved" : "WhatsApp"}
              selected={people.map((p) => p.to)}
              onPick={toggle}
            />
          )}
        </Card>
        <div className="stack">
          <Card className="pad stack">
            <div className="row">
              <h2>{status ? "Status update" : "Message"}</h2>
              <small>
                {text.length} / {max}
              </small>
            </div>
            <Textarea
              className="editor"
              aria-label="Message"
              value={text}
              onChange={(e) => write(e.target.value)}
              maxLength={max}
              placeholder={file ? "Add a caption…" : "Write your message…"}
              rows={6}
              style={
                status && !file
                  ? {
                      background: color,
                      fontFamily: ["inherit", "serif", "monospace", "cursive", "fantasy", "sans-serif"][font],
                    }
                  : {}
              }
            />
            {status && !file && (
              <div className="tools">
                <div className="inlineItems wrapline">
                  {colors.map((c, i) => (
                    <Button
                      variant="outline"
                      key={c}
                      aria-label={"Background " + (i + 1)}
                      className="swatch"
                      aria-pressed={color === c}
                      style={{ background: c }}
                      onClick={() => paint(c)}
                    >
                      {color === c && <Check />}
                    </Button>
                  ))}
                </div>
                <Choice aria-label="Font" value={font} onValueChange={(v) => setFont(+v)}>
                  {["Default", "Serif", "Mono", "Script", "Display", "Sans"].map((v, i) => (
                    <SelectItem value={String(i)} key={v}>
                      {v}
                    </SelectItem>
                  ))}
                </Choice>
              </div>
            )}
            {file ? (
              <>
                <div className="row">
                  <div className="rowText">{file.name}</div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove attachment"
                    onClick={() => attach(undefined)}
                  >
                    <X />
                  </Button>
                </div>
                {preview &&
                  (kind === "image" ? (
                    <img className="media" src={preview} alt="Attachment preview" />
                  ) : kind === "video" ? (
                    <video className="media" controls src={preview} />
                  ) : kind === "audio" ? (
                    <audio controls src={preview} />
                  ) : null)}
              </>
            ) : (
              <Button variant="outline" asChild className="file">
                <Label>
                  <Paperclip />
                  Attach {status ? "photo or video" : "media or file"}
                  <Input
                    type="file"
                    accept={status ? "image/*,video/*" : undefined}
                    onChange={(e) => attach(e.target.files?.[0])}
                  />
                </Label>
              </Button>
            )}
          </Card>
          <Card className="pad stack">
            <div className="tools">
              <h2>Delivery</h2>
              <Segments
                label="Delivery time"
                value={now ? "now" : "later"}
                change={(v) => immediate(v === "now")}
                options={[
                  ["later", "Schedule"],
                  ["now", "Send now"],
                ]}
              />
            </div>
            {!now && (
              <>
                <ScheduleTime value={when} onChange={set} zone={tz} />
                <div className="wrapline inlineItems">
                  {(["in1h", "tonight", "tomorrow9", "monday9"] as const).map((k, i) => (
                    <Button
                      variant="outline"
                      size="sm"
                      className="chip"
                      key={k}
                      onClick={() => set(quickScheduleLocal(k, tz))}
                    >
                      {["In 1 hour", "Tonight", "Tomorrow 9am", "Monday 9am"][i]}
                    </Button>
                  ))}
                </div>
                <div className="tools">
                  <Field title="Repeat">
                    <Choice
                      value={repeat.frequency}
                      onValueChange={(v) =>
                        update({
                          ...DEFAULT_REPEAT,
                          frequency: v as RepeatSettings["frequency"],
                        })
                      }
                    >
                      {["none", "daily", "weekdays", "weekly", "monthly"].map((f) => (
                        <SelectItem value={f} key={f}>
                          {f === "none" ? "Once" : f}
                        </SelectItem>
                      ))}
                    </Choice>
                  </Field>
                  {repeat.frequency !== "none" && (
                    <Field title="Total sends per recipient">
                      <Input
                        type="number"
                        min={2}
                        max={30}
                        value={repeat.count}
                        onChange={(e) =>
                          update({ ...repeat, count: Math.min(30, Math.max(2, +e.target.value)) })
                        }
                      />
                    </Field>
                  )}
                </div>
                {repeat.frequency === "weekly" && (
                  <ToggleGroup
                    type="multiple"
                    variant="outline"
                    spacing={1}
                    className="flex-wrap"
                    aria-label="Repeat days"
                    value={repeat.weekdays.map(String)}
                    onValueChange={(days) => update({ ...repeat, weekdays: days.map(Number) })}
                  >
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                      <ToggleGroupItem key={d} value={String(i)}>
                        {d}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
                {repeat.frequency !== "none" && (
                  <>
                    <div className="inlineItems wrapline">
                      <Input
                        aria-label="Extra send time"
                        type="time"
                        value={extra}
                        onChange={(e) => time(e.target.value)}
                      />
                      <Button
                        variant="outline"
                        onClick={() => {
                          const t = timeInputToMinutes(extra);
                          if (t != null) update({ ...repeat, times: [...new Set([...repeat.times, t])] });
                          time("");
                        }}
                      >
                        Add time
                      </Button>
                      {repeat.times.map((t) => (
                        <Button
                          variant="outline"
                          size="sm"
                          className="chip"
                          key={t}
                          onClick={() => update({ ...repeat, times: repeat.times.filter((x) => x !== t) })}
                        >
                          {minutesToTimeInput(t)}
                          <X />
                        </Button>
                      ))}
                    </div>
                    <Accordion type="single" collapsible>
                      <AccordionItem value="preview">
                        <AccordionTrigger>Preview {dates.length} sends</AccordionTrigger>
                        <AccordionContent>
                          {dates.map((d) => (
                            <p key={+d}>{formatScheduleTime(d, tz)}</p>
                          ))}
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </>
                )}
              </>
            )}
            {limit === 0 ? (
              <Alert>
                <AlertDescription>
                  <Link to="/app/billing">Upgrade to enable {mode} posts →</Link>
                </AlertDescription>
              </Alert>
            ) : null}
            {a.feedback}
            {result && (
              <Alert variant="destructive">
                <AlertDescription>
                  <a href={status ? "/app/status" : "/app/queue"}>{result}</a>
                </AlertDescription>
              </Alert>
            )}
            <Button disabled={a.busy || limit === 0 || !!result} onClick={() => a.run(submit)}>
              {now ? <Send /> : <CalendarClock />}
              {a.busy ? progress || "Working…" : now ? "Send now" : "Schedule " + mode.toLowerCase()}
            </Button>
          </Card>
        </div>
      </FieldSet>
    </>
  );
}
