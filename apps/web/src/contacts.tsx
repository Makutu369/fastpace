import { useEffect, useState } from "react";
import { Pencil, MessageCircle, Plus, RefreshCw, Trash2, Check } from "lucide-react";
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
    <select aria-label="WhatsApp number" value={id || ""} onChange={(e) => change(e.target.value)}>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.label} · {a.status}
        </option>
      ))}
    </select>
  );
}
export function Contacts() {
  const { q, account, accounts, change } = useNumbers();
  const [tab, set] = useState<Source>("Saved"),
    [adding, add] = useState(false);
  return (
    <>
      <Heading title="Contacts" sub="Saved recipients and your WhatsApp directory.">
        <button className="primary" onClick={() => add(true)}>
          <Plus />
          Add contact
        </button>
      </Heading>
      <div className="tools">
        <div className="tabs">
          {(["Saved", "WhatsApp", "Groups"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => set(t)}>
              {t}
            </button>
          ))}
        </div>
        {accounts.length > 0 && <Numbers accounts={accounts} id={account?.id} change={change} />}
      </div>
      <Problem error={q.error} retry={q.refetch} />
      <section className="panel">
        <Directory key={tab + account?.id} account={account} source={tab} />
      </section>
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
        <input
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
          <select
            aria-label="Subscription"
            value={filter}
            onChange={(e) => {
              choose(e.target.value);
              set(0);
            }}
          >
            <option value="all">All contacts</option>
            <option value="subscribed">Subscribed</option>
            <option value="opted_out">Opted out</option>
          </select>
        ) : (
          <button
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
            <RefreshCw className={sync.busy ? "spin" : ""} />
            Sync
          </button>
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
      <div className="directoryRows">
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
              <div className="grow">
                <strong>{p.name}</strong>
                <small>
                  {p.caption}
                  {off ? " · Opted out" : ""}
                </small>
              </div>
            </>
          );
          return onPick ? (
            <button
              className="entry"
              key={p.to}
              onClick={() => onPick(p)}
              disabled={off}
              aria-pressed={active}
            >
              {info}
              <span className="tick">{active && <Check />}</span>
            </button>
          ) : (
            <div className="entry" key={p.to}>
              {info}
              {p.contact && (
                <button className="icon" aria-label={"Edit " + p.name} onClick={() => open(p.contact)}>
                  <Pencil />
                </button>
              )}
              {!off && !p.to.endsWith("@lid") && (
                <a
                  className="btn"
                  aria-label={"Message " + p.name}
                  href={"/app/schedule" + buildQuery({ accountId: account?.id, to: p.to, name: p.name })}
                >
                  <MessageCircle />
                  Message
                </a>
              )}
            </div>
          );
        })}
      </div>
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
          <input
            type="tel"
            name="phone"
            required
            disabled={!!c}
            defaultValue={c?.phone}
            placeholder="Include the country code"
          />
        </Field>
        <Field title="Name">
          <input name="name" maxLength={120} defaultValue={c?.name || ""} />
        </Field>
        <Field title="Email">
          <input type="email" name="email" defaultValue={c?.email || ""} />
        </Field>
        <Field title="Consent source">
          <input name="consentSource" maxLength={200} defaultValue={c?.consentSource || ""} />
        </Field>
        <Field title="Notes">
          <textarea name="notes" maxLength={1000} defaultValue={c?.notes || ""} />
        </Field>
        {a.feedback}
        <button className="primary" disabled={a.busy}>
          Save contact
        </button>
      </form>
      {c && (
        <div className="row">
          <button
            disabled={a.busy}
            onClick={() => {
              if (
                confirm(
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
          </button>
          <button
            className="danger"
            disabled={a.busy}
            onClick={() => {
              if (confirm("Delete this contact?"))
                void a.run(async () => {
                  await api(path, { method: "DELETE" });
                  close();
                });
            }}
          >
            <Trash2 />
            Delete
          </button>
        </div>
      )}
    </Modal>
  );
}
