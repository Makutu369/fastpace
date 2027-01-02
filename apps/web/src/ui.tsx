export { Brand } from "./brand";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, ChevronLeft, ChevronRight, Inbox, LoaderCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, errorMessage } from "./data";
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" /> Loading…
    </div>
  );
}
export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  return error ? (
    <div role="alert" className="notice warn">
      {errorMessage(error)} {retry && <button onClick={retry}>Try again</button>}
    </div>
  ) : null;
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox />
      {children}
    </div>
  );
}
export function State({ value }: { value: string }) {
  return <span className={"state " + value}>{value.replaceAll("_", " ")}</span>;
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="stack">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Pager({
  page,
  set,
  total,
  size = 20,
}: {
  page: number;
  set: (p: number) => void;
  total: number;
  size?: number;
}) {
  return total > size ? (
    <div className="row pad">
      <small>
        {page * size + 1}–{Math.min(total, (page + 1) * size)} of {total}
      </small>
      <div className="flex">
        <button aria-label="Previous" disabled={!page} onClick={() => set(page - 1)}>
          <ChevronLeft />
        </button>
        <button aria-label="Next" disabled={(page + 1) * size >= total} onClick={() => set(page + 1)}>
          <ChevronRight />
        </button>
      </div>
    </div>
  ) : null;
}
export function useAction() {
  const client = useQueryClient();
  const [busy, set] = useState(false),
    [error, fail] = useState<unknown>(),
    [note, tell] = useState("");
  const lock = useRef(false);
  async function run(fn: () => Promise<unknown>, msg = "", refresh = true) {
    if (lock.current) return;
    lock.current = true;
    set(true);
    fail(undefined);
    tell("");
    try {
      await fn();
      tell(msg);
      if (refresh)
        void client.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).includes("/wa-") });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) location.assign("/login");
      else fail(e);
    } finally {
      lock.current = false;
      set(false);
    }
  }
  return {
    run,
    busy,
    clear: () => {
      fail(undefined);
      tell("");
    },
    feedback: (
      <>
        <Problem error={error} />
        {note && (
          <div role="status" className="notice">
            {note}
          </div>
        )}
      </>
    ),
  };
}
export function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className="field">
      {title}
      {children}
    </label>
  );
}
export function Heading({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return (
    <header className="row heading">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {children}
    </header>
  );
}
