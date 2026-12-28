import * as React from "react";

/** Runs `callback` on an interval while the tab is visible. Pass `null` to pause. */
export function useInterval(callback: () => void, delay: number | null) {
  const saved = React.useRef(callback);
  React.useEffect(() => {
    saved.current = callback;
  }, [callback]);
  React.useEffect(() => {
    if (delay === null) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") saved.current();
    }, delay);
    return () => window.clearInterval(id);
  }, [delay]);
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Fires a callback when the user presses Escape. */
export function useEscape(handler: () => void, enabled = true) {
  const saved = React.useRef(handler);
  React.useEffect(() => {
    saved.current = handler;
  }, [handler]);
  React.useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") saved.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled]);
}
