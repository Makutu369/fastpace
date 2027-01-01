import * as React from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "~/lib/utils";
import { Button } from "./ui";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = React.createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

let nextId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);

  const dismiss = React.useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = React.useCallback(
    (tone: ToastTone, message: string) => {
      const id = nextId++;
      setItems((prev) => [...prev.slice(-3), { id, tone, message }]);
      setTimeout(() => dismiss(id), tone === "error" ? 6500 : 4200);
    },
    [dismiss],
  );

  const api = React.useMemo<ToastApi>(
    () => ({
      success: (message: string) => push("success", message),
      error: (message: string) => push("error", message),
      info: (message: string) => push("info", message),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:inset-x-auto sm:right-4 sm:items-end sm:pb-4"
        aria-live="polite"
        aria-atomic="false"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border px-4 py-3 text-[15.5px] font-medium leading-snug shadow-pop animate-pop-in backdrop-blur-xl",
              item.tone === "success" && "border-[#682ee1]/50 bg-[#1a1919]/95 text-white",
              item.tone === "error" && "border-danger/45 bg-[#2a1215]/95 text-[#fecaca]",
              item.tone === "info" && "border-white/15 bg-surface-raised/95 text-white",
            )}
          >
            {item.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-lime" aria-hidden />
            ) : item.tone === "error" ? (
              <AlertTriangle className="mt-0.5 size-4.5 shrink-0 text-danger" aria-hidden />
            ) : (
              <Info className="mt-0.5 size-4.5 shrink-0 text-brand-bright" aria-hidden />
            )}
            <span className="min-w-0 flex-1">{item.message}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="-mr-1 size-6 rounded-full p-0.5 opacity-60 hover:bg-transparent hover:text-white hover:opacity-100"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
