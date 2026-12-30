import { useSyncExternalStore } from "react";

type Theme = "dark" | "light";

function subscribe(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function useTheme() {
  return useSyncExternalStore(
    subscribe,
    (): Theme => document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    (): Theme => "light",
  );
}

export function applyTheme(next: Theme) {
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("fastpace-theme", next);
  } catch {
    // The active page still uses the selection if storage is disabled.
  }
}
