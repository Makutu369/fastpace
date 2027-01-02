import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Item } from "@/components/ui/item";
import { SelectItem } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Choice, Segments } from "./controls";
import { useEffect, useState } from "react";
import { Pencil, MessageCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { Avatar } from "./avatar";
import {
  api,
  buildQuery,
  displayPhone,
  useResource,
  useSearchText,
  type Account,
  type Contact,
  type WaContact,
  type WaGroup,
} from "./data";
import { Heading, Field, Modal, Pager, Problem, Loading, Empty, useAction } from "./ui";

type Source = "Saved" | "WhatsApp" | "Groups";
export type Person = { to: string; name: string; caption: string; contact?: Contact };
export function useNumbers(initial = "") {
  const q = useResource<{ accounts: Account[] }>("/accounts");
  const [id, change] = useState(initial);
  const accounts = q.data?.accounts || [];
  const account =
    accounts.find((a) => a.id === id) || accounts.find((a) => a.status === "connected") || accounts[0];
  return { q, account, accounts, change };
}
export function Numbers({
  accounts,
  id,
  change,
}: {
  accounts: Account[];
  id?: string;
  change: (id: string) => void;
}) {
  return (
    <Choice aria-label="WhatsApp number" value={id || ""} onValueChange={(v) => change(v)}>
      {accounts.map((a) => (
        <SelectItem key={a.id} value={a.id}>
          {a.label} · {a.status}
        </SelectItem>
      ))}
    </Choice>
  );
}
export function Contacts() {
  const { q, account, accounts, change } = useNumbers();
  const [tab, set] = useState<Source>("Saved"),
    [adding, add] = useState(false);
  return (
    <>
      <Heading title="Contacts" sub="Saved recipients and your WhatsApp directory.">
        <Button onClick={() => add(true)}>
          <Plus />
          Add contact
        </Button>
      </Heading>
      <div className="tools">
        <Segments
          label="Contact source"
          value={tab}
          change={set}
          options={[
            ["Saved", "Saved"],
            ["WhatsApp", "WhatsApp"],
            ["Groups", "Groups"],
          ]}
        />
        {accounts.length > 0 && <Numbers accounts={accounts} id={account?.id} change={change} />}
      </div>
      <Problem error={q.error} retry={q.refetch} />
      <Card className="panel">
        <Directory key={tab + account?.id} account={account} source={tab} />
      </Card>
      {adding && <ContactForm close={() => add(false)} />}
    </>
  );
}
export function Directory({
  account,
  source,
  selected = [],
  onPick,
}: {
  account?: Account;
  source: Source;
  selected?: string[];
  onPick?: (p: Person) => void;
}) {
  const [query, search] = useState(""),
    [page, set] = useState(0),
    [filter, choose] = useState("all"),
    [edit, open] = useState<Contact>();
  const term = useSearchText(query),
    saved = source === "Saved",
    group = source === "Groups";
  const path = "/accounts/" + account?.id + (group ? "/wa-groups" : "/wa-contacts");
  const local = useResource<{ contacts: Contact[]; total: number }>(
    "/contacts" + buildQuery({ search: term, filter, offset: page * 20, limit: 20 }),
    saved,
  );
  const remote = useResource<{ contacts?: WaContact[]; groups?: WaGroup[] }>(
    path + buildQuery({ search: term }),
    !saved && !!account,
  );
  const q = saved ? local : remote;
  const cache = useQueryClient(),
    sync = useAction();
  const list: Person[] = saved
    ? (local.data?.contacts || []).map((c) => ({
        name: c.name || displayPhone(c.phone),
        to: c.phone,
        caption: displayPhone(c.phone),
        contact: c,
      }))
    : group
      ? (remote.data?.groups || []).map((g) => ({
          name: g.subject,
          to: g.id,
          caption: g.participantCount ? g.participantCount + " members" : g.id,
        }))
      : (remote.data?.contacts || [])
          .filter((c) => !c.id.endsWith("@lid") || c.name || c.notify || c.verifiedName)
          .map((c) => {
            const caption = c.id.endsWith("@lid")
              ? "Private WhatsApp ID"
              : displayPhone("+" + c.id.split("@")[0]);
            return { name: c.name || c.notify || c.verifiedName || caption, to: c.id, caption };
          });
  const total = saved ? local.data?.total || 0 : list.length;
  useEffect(() => {
    if (q.data && page > 0 && page * 20 >= total) set(Math.max(0, Math.ceil(total / 20) - 1));
  }, [page, total, q.data]);
  if (!saved && !account)
    return (
      <Empty>
        <a href="/app/accounts">Link a number to view your WhatsApp directory →</a>
      </Empty>
    );
  return (
    <div className="directory">
      <div className="tools pad">
        <Input
          type="search"
          aria-label="Search directory"
          placeholder={group ? "Search groups" : "Search name or number"}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            set(0);
          }}
        />
        {saved ? (
          <Choice
            aria-label="Subscription"
            value={filter}
            onValueChange={(v) => {
              choose(v);
              set(0);
            }}
          >
            <SelectItem value="all">All contacts</SelectItem>
            <SelectItem value="subscribed">Subscribed</SelectItem>
            <SelectItem value="opted_out">Opted out</SelectItem>
          </Choice>
        ) : (
          <Button
            variant="outline"
            disabled={sync.busy}
            onClick={() =>
              sync.run(async () => {
                const result = await api(path + "?refresh=true");
                cache.setQueryData([path], result);
                search("");
                set(0);
              })
            }
          >
            <RefreshCw className={sync.busy ? "animate-spin" : ""} />
            Sync
          </Button>
        )}
      </div>
      {sync.feedback}
      <Problem error={q.error} retry={q.refetch} />
      {q.isPending ? (
        <Loading />
      ) : !q.error && !list.length ? (
        <Empty>
          {term ? "No matches" : saved ? "No saved contacts yet" : "Sync to load your WhatsApp directory"}
        </Empty>
      ) : null}
      <ScrollArea className="directoryRows">
        {(saved ? list : list.slice(page * 20, page * 20 + 20)).map((p) => {
          const off = p.contact?.optedOut,
            active = selected.includes(p.to);
          const info = (
            <>
              <Avatar
                account={account?.status === "connected" ? account.id : undefined}
                to={p.to}
                name={p.name}
              />
              <div className="rowText">
                <strong>{p.name}</strong>
                <small>
                  {p.caption}
                  {off ? " · Opted out" : ""}
                </small>
              </div>
            </>
          );
          return onPick ? (
            <Label className="entry cursor-pointer has-disabled:opacity-50" key={p.to}>
              {info}
              <Checkbox checked={active} disabled={off} onCheckedChange={() => onPick(p)} />
            </Label>
          ) : (
            <Item className="entry" key={p.to}>
              {info}
              {p.contact && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={"Edit " + p.name}
                  onClick={() => open(p.contact)}
                >
                  <Pencil />
                </Button>
              )}
              {!off && !p.to.endsWith("@lid") && (
                <Button asChild variant="outline">
                  <a
                    className="btn"
                    aria-label={"Message " + p.name}
                    href={"/app/schedule" + buildQuery({ accountId: account?.id, to: p.to, name: p.name })}
                  >
                    <MessageCircle />
                    Message
                  </a>
                </Button>
              )}
            </Item>
          );
        })}
      </ScrollArea>
      <Pager total={total} page={page} set={set} />
      {edit && <ContactForm contact={edit} close={() => open(undefined)} />}
    </div>
  );
}
function ContactForm({ contact: c, close }: { contact?: Contact; close: () => void }) {
  const a = useAction();
  const path = "/contacts" + (c ? "/" + c.id : "");
  return (
    <Modal title={c ? "Edit contact" : "Add contact"} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget));
          void a.run(async () => {
            await api(path, { body, method: c ? "PATCH" : "POST" });
            close();
          });
        }}
      >
        <Field title="Phone number">
          <Input
            type="tel"
            name="phone"
            required
            disabled={!!c}
            defaultValue={c?.phone}
            placeholder="Include the country code"
          />
        </Field>
        <Field title="Name">
          <Input name="name" maxLength={120} defaultValue={c?.name || ""} />
        </Field>
        <Field title="Email">
          <Input type="email" name="email" defaultValue={c?.email || ""} />
        </Field>
        <Field title="Consent source">
          <Input name="consentSource" maxLength={200} defaultValue={c?.consentSource || ""} />
        </Field>
        <Field title="Notes">
          <Textarea name="notes" maxLength={1000} defaultValue={c?.notes || ""} />
        </Field>
        {a.feedback}
        <Button disabled={a.busy}>Save contact</Button>
      </form>
      {c && (
        <div className="row">
          <Button
            variant="outline"
            disabled={a.busy}
            onClick={async () => {
              if (
                await a.confirm(
                  c.optedOut
                    ? "Has this contact asked to resubscribe?"
                    : "Opt out and cancel pending messages?",
                )
              )
                void a.run(async () => {
                  await api(path, { method: "PATCH", body: { optedOut: !c.optedOut } });
                  close();
                });
            }}
          >
            {c.optedOut ? "Resubscribe" : "Opt out"}
          </Button>
          <Button
            variant="destructive"
            disabled={a.busy}
            onClick={async () => {
              if (await a.confirm("Delete this contact?"))
                void a.run(async () => {
                  await api(path, { method: "DELETE" });
                  close();
                });
            }}
          >
            <Trash2 />
            Delete
          </Button>
        </div>
      )}
    </Modal>
  );
}
