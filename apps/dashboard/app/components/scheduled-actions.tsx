import * as React from "react";
import { api, errorMessage } from "~/lib/api";
import { utcToZonedInput, zonedTimeToUtc } from "~/lib/datetime";
import { Alert, Button, Field, Input, Textarea } from "./ui";

type Item = {
  id: string;
  body: string | null;
  scheduledFor: string;
  status: string;
  jobStatus?: string | null;
  jobOutcome?: string | null;
};

export function ScheduledActions({ item, timezone, kind, allowRetry = false, onChanged }: {
  item: Item;
  timezone: string;
  kind: "message" | "Status";
  allowRetry?: boolean;
  onChanged: () => void;
}) {
  const [mode, setMode] = React.useState<"edit" | "delete" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const editable = ["scheduled", "paused"].includes(item.status) &&
    ["pending", "retry", "paused"].includes(item.jobStatus ?? "");
  const retryable = allowRetry && item.status === "failed" && item.jobOutcome === "not_sent";
  if (!editable && !retryable) return null;

  async function submit(action: "edit" | "delete" | "retry", fields?: FormData) {
    setError(null);
    const url = "/scheduled/" + encodeURIComponent(item.id);
    setBusy(true);
    try {
      if (action === "edit") {
        const local = String(fields?.get("scheduledFor") || "");
        const time = zonedTimeToUtc(local, timezone);
        if (!time || time <= new Date() || utcToZonedInput(time, timezone) !== local) {
          throw new Error("Choose a valid future time in " + timezone + ".");
        }
        await api(url, { method: "PATCH", body: { text: String(fields?.get("text") ?? ""), scheduledFor: time.toISOString() } });
      } else if (action === "delete") {
        await api(url, { method: "DELETE" });
      } else {
        await api(url + "/retry", { method: "POST" });
      }
      onChanged();
    } catch (err) {
      setError(errorMessage(err, "Couldn't update the scheduled item."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line-soft bg-paper p-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {mode === "edit" ? (
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void submit("edit", new FormData(e.currentTarget)); }}>
          <Field label="Text or caption" htmlFor="scheduled-edit-text">
            <Textarea id="scheduled-edit-text" name="text" defaultValue={item.body ?? ""} maxLength={kind === "Status" ? 700 : 4096} />
          </Field>
          <Field label={`Scheduled time (${timezone})`} htmlFor="scheduled-edit-time">
            <Input id="scheduled-edit-time" type="datetime-local" name="scheduledFor" required
              defaultValue={utcToZonedInput(new Date(item.scheduledFor), timezone)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy}>Save changes</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setMode(null)}>Back</Button>
          </div>
        </form>
      ) : mode === "delete" ? (
        <>
          <p className="text-sm text-ink-soft">Delete this scheduled {kind}? It will be removed from the queue.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger-soft" loading={busy} onClick={() => void submit("delete")}>Confirm delete</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setMode(null)}>Keep it</Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          {editable && <>
            <Button variant="secondary" size="sm" onClick={() => setMode("edit")}>Edit {kind}</Button>
            <Button variant="danger-soft" size="sm" onClick={() => setMode("delete")}>Delete {kind}</Button>
          </>}
          {retryable && <Button size="sm" loading={busy} onClick={() => void submit("retry")}>Retry Status</Button>}
        </div>
      )}
    </section>
  );
}
