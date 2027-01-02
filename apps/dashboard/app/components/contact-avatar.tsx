import * as React from "react";
import { api } from "../lib/api";
import { cn, initials } from "../lib/utils";

type PhotoRequest = { jid: string; show: (url: string) => void };
const queues = new Map<string, Set<PhotoRequest>>();

// Coalesce visible rows into one request per linked number, including when
// a picker contains hundreds of contacts or two rows share a recipient.
function enqueue(accountId: string, request: PhotoRequest) {
  const queue = queues.get(accountId) ?? new Set<PhotoRequest>();
  if (!queues.has(accountId)) {
    queues.set(accountId, queue);
    setTimeout(() => {
      queues.delete(accountId);
      const jids = [...new Set([...queue].map(row => row.jid))];
      for (let i = 0; i < jids.length; i += 20) {
        void api<{ photos: Record<string, string> }>(`/accounts/${encodeURIComponent(accountId)}/wa-photos`, {
          body: { jids: jids.slice(i, i + 20) },
        }).then(({ photos }) => {
          for (const row of queue) {
            if (photos[row.jid]) row.show(photos[row.jid]);
          }
        }).catch(() => { /* Initials remain available offline. */ });
      }
    }, 80);
  }
  queue.add(request);
  return () => { queue.delete(request); };
}

export function useContactPhoto(accountId: string | undefined, recipient: string) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const jid = /^\+?\d+$/.test(recipient) ? recipient.replace(/^\+/, "") + "@s.whatsapp.net" : recipient;
  const [photo, setPhoto] = React.useState<{ accountId: string; jid: string; url: string }>();
  const url = photo && photo.accountId === accountId && photo.jid === jid ? photo.url : undefined;

  React.useEffect(() => {
    if (!accountId || !jid || !ref.current) return;
    const request = { jid, show: (url: string) => setPhoto({ accountId, jid, url }) };
    if (typeof IntersectionObserver === "undefined") return enqueue(accountId, request);
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      cancel = enqueue(accountId, request);
    }, { rootMargin: "80px" });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }, [accountId, jid]);

  return { ref, url, clear: () => setPhoto(undefined) };
}

export function ContactAvatar({ accountId, recipient, name, className }: {
  accountId?: string;
  recipient: string;
  name: string;
  className?: string;
}) {
  const { ref, url, clear } = useContactPhoto(accountId, recipient);
  return (
    <span ref={ref} aria-hidden className={cn(
      "relative inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 text-xs font-bold text-ink-soft",
      className,
    )}>
      {initials(name)}
      {url && <img key={url} src={url} alt="" referrerPolicy="no-referrer"
        className="absolute inset-0 size-full object-cover opacity-0"
        onLoad={e => e.currentTarget.classList.remove("opacity-0")}
        onError={clear} />}
    </span>
  );
}
