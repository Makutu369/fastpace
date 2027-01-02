import { useEffect, useRef, useState } from "react";
import { useMe } from "./shell";
import {
  api,
  allTimezones,
  formatDateShort,
  param,
  useResource,
  money,
  type MembersResponse,
  type AuditEntry,
  type BillingResponse,
  type Plan,
} from "./data";
import { Heading, Field, Problem, Empty, Loading, useAction, State } from "./ui";
import { Plans } from "./public";

export function Billing() {
  const me = useMe(),
    q = useResource<BillingResponse>("/billing"),
    a = useAction();
  const ref = param("reference") || param("trxref"),
    verified = useRef("");
  useEffect(() => {
    if (ref && ref !== verified.current) {
      verified.current = ref;
      void a.run(async () => {
        const r = await api<{ status: string }>("/billing/verify", { body: { reference: ref } });
        if (r.status !== "success") throw Error("Payment status: " + r.status);
        history.replaceState(history.state, "", location.pathname);
      }, "Payment verified.");
    }
  }, [ref]);
  const d = q.data;
  if (!d) return q.error ? <Problem error={q.error} retry={q.refetch} /> : <Loading />;
  function choose(p: Plan) {
    if (
      !confirm(
        p.priceMinor
          ? "Continue to Paystack for " + p.name + " at " + money(p.priceMinor, p.currency) + " per month?"
          : "Switch to Free and end your paid plan?",
      )
    )
      return;
    void a.run(async () => {
      const r = await api<{ authorizationUrl?: string; free?: boolean }>("/billing/checkout", {
        body: { planCode: p.code },
      });
      if (r.authorizationUrl) location.assign(r.authorizationUrl);
      else if (!r.free) throw Error("Payment link unavailable.");
    });
  }
  const s = d.subscription;
  return (
    <>
      <Heading
        title="Billing"
        sub={
          d.plan.name +
          " plan" +
          (s?.currentPeriodEnd
            ? " · " +
              (s.cancelAtPeriodEnd ? "Ends " : "Current period ends ") +
              formatDateShort(s.currentPeriodEnd)
            : "")
        }
      >
        {me.role !== "member" && s?.recurring && !s.cancelAtPeriodEnd && (
          <button
            disabled={a.busy}
            onClick={() => {
              if (confirm("Stop renewal at the end of this billing period?"))
                void a.run(() => api("/billing/cancel", { method: "POST" }), "Renewal canceled.");
            }}
          >
            Cancel renewal
          </button>
        )}
      </Heading>
      {a.feedback}
      <section className="panel pad quotas">
        {Object.entries(d.quota).map(([k, v]) => (
          <div key={k}>
            <div className="row">
              <small>{k.replace(/([A-Z])/g, " $1")}</small>
              {v.used} / {v.limit ?? "∞"}
            </div>
            <progress value={v.limit ? v.used : 0} max={v.limit || 1} />
          </div>
        ))}
      </section>
      {param("plan") && <p>Selected plan · {param("plan")}</p>}
      <Plans
        plans={d.plans}
        current={d.plan.code}
        choose={choose}
        disabled={a.busy || me.role === "member"}
      />
      <section className="panel">
        <h2 className="pad">Payments</h2>
        {d.payments.map((p) => (
          <div className="entry" key={p.id}>
            <div className="grow">
              {p.planCode}
              <small>
                {formatDateShort(p.createdAt)} · {p.reference}
              </small>
            </div>
            {money(p.amountMinor, p.currency)}
            <State value={p.status} />
          </div>
        ))}
        {!d.payments.length && <Empty>No payments yet</Empty>}
      </section>
    </>
  );
}
export function Settings() {
  const me = useMe(),
    admin = me.role !== "member",
    a = useAction(),
    team = useResource<MembersResponse>("/workspace/members");
  const [audit, view] = useState(false),
    [url, show] = useState("");
  const events = useResource<{ entries: AuditEntry[] }>("/workspace/audit?limit=50", audit && admin);
  function remove(path: string, title: string) {
    if (confirm(title + "?"))
      void a.run(() => api("/workspace/" + path, { method: "DELETE" }), "Access updated.");
  }
  const { workspace: w } = me;
  return (
    <>
      <Heading title="Settings" sub="Workspace preferences and team access." />
      {a.feedback}
      <div className="split">
        <form
          className="panel stack pad"
          onSubmit={(e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            void a.run(() => api("/workspace", { method: "PATCH", body }), "Workspace saved.");
          }}
        >
          <h2>Workspace</h2>
          <Field title="Workspace name">
            <input
              name="name"
              defaultValue={w.name}
              minLength={2}
              maxLength={80}
              required
              disabled={!admin}
            />
          </Field>
          <Field title="Time zone">
            <select name="timezone" defaultValue={w.timezone} disabled={!admin}>
              {[...new Set([w.timezone, ...allTimezones()])].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          {admin && (
            <button className="primary" disabled={a.busy}>
              Save changes
            </button>
          )}
        </form>
        <div className="panel pad stack">
          <h2>Profile</h2>
          <strong>{me.user.name}</strong>
          <p>{me.user.email}</p>
          <State value={me.role} />
          <a className="textlink" href="/forgot-password">
            Reset password →
          </a>
        </div>
      </div>
      <section className="panel">
        <h2 className="pad">Members</h2>
        <Problem error={team.error} retry={team.refetch} />
        {team.data?.members.map((m) => (
          <div className="entry" key={m.id}>
            <div className="grow">
              <strong>{m.name}</strong>
              <small>{m.email}</small>
            </div>
            {admin && m.role !== "owner" && m.userId !== me.user.id ? (
              <>
                <select
                  aria-label={"Role for " + m.name}
                  value={m.role}
                  disabled={a.busy}
                  onChange={(e) => {
                    const role = e.target.value;
                    void a.run(
                      () => api("/workspace/members/" + m.id, { method: "PATCH", body: { role } }),
                      "Role updated.",
                    );
                  }}
                >
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                </select>
                <button className="danger" onClick={() => remove("members/" + m.id, "Remove " + m.name)}>
                  Remove
                </button>
              </>
            ) : (
              <State value={m.role} />
            )}
          </div>
        ))}
        {admin && (
          <>
            <form
              className="tools pad"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  body = Object.fromEntries(new FormData(form));
                void a.run(async () => {
                  const r = await api<{ inviteUrl: string }>("/workspace/invites", { body });
                  show(r.inviteUrl);
                  form.reset();
                }, "Invitation created.");
              }}
            >
              <input
                name="email"
                type="email"
                aria-label="Invite email"
                placeholder="teammate@company.com"
                required
              />
              <select name="role" aria-label="Invite role">
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
              <button disabled={a.busy}>Invite teammate</button>
            </form>
            {url && (
              <input
                className="invite"
                readOnly
                aria-label="Invitation link"
                onFocus={(e) => e.target.select()}
                value={url}
              />
            )}
            {team.data?.invites.map((i) => (
              <div className="entry" key={i.id}>
                <div className="grow">
                  {i.email}
                  <small>Pending · {i.role}</small>
                </div>
                <button
                  onClick={() => a.run(() => navigator.clipboard.writeText(i.inviteUrl), "Link copied.")}
                >
                  Copy link
                </button>
                <button onClick={() => remove("invites/" + i.id, "Revoke invitation")}>Revoke</button>
              </div>
            ))}
          </>
        )}
      </section>
      {admin && (
        <section className="panel">
          <button className="entry" aria-expanded={audit} onClick={() => view(!audit)}>
            {audit ? "Hide" : "View"} audit log
          </button>
          {audit && (
            <>
              <Problem error={events.error} />
              {events.isPending && <Loading />}
              {events.data?.entries.map((x) => (
                <div key={x.id} className="entry">
                  <div className="grow">
                    {x.action}
                    <small>{x.actorName || x.actorEmail}</small>
                  </div>
                  {formatDateShort(x.createdAt)}
                </div>
              ))}
              {!events.data?.entries.length && !events.isPending && <Empty>No events</Empty>}
            </>
          )}
        </section>
      )}
    </>
  );
}
