export { Brand } from "./brand";
import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Empty as EmptyState, EmptyMedia } from "@/components/ui/empty";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogTitle,
  AlertDialogContent,
  AlertDialogCancel,
  AlertDialogAction,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field as FormField, FieldLabel } from "@/components/ui/field";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, errorMessage } from "./data";
export function Loading() {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-muted-foreground">
      <Spinner className="size-5" /> Loading...
    </div>
  );
}
export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  return error ? (
    <Alert variant="destructive">
      <AlertDescription>
        {errorMessage(error)}{" "}
        {retry && (
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            Try again
          </Button>
        )}
      </AlertDescription>
    </Alert>
  ) : null;
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <EmptyState className="min-h-44 text-muted-foreground">
      <EmptyMedia variant="icon">
        <Inbox />
      </EmptyMedia>
      {children}
    </EmptyState>
  );
}
export function State({ value }: { value: string }) {
  return (
    <Badge variant="outline" className={"state " + value}>
      {value.replaceAll("_", " ")}
    </Badge>
  );
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90dvh] overflow-y-auto bg-card sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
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
      <div className="inlineItems">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous"
          disabled={!page}
          onClick={() => set(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next"
          disabled={(page + 1) * size >= total}
          onClick={() => set(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  ) : null;
}
export function useAction() {
  const client = useQueryClient();
  const [busy, set] = useState(false),
    [error, fail] = useState<unknown>(),
    [note, tell] = useState("");
  const [question, ask] = useState<{ message: string; resolve: (answer: boolean) => void }>();
  function confirm(message: string) {
    return new Promise<boolean>((resolve) => ask({ message, resolve }));
  }
  function answer(confirmed: boolean) {
    question?.resolve(confirmed);
    ask(undefined);
  }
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
    confirm,
    busy,
    clear: () => {
      fail(undefined);
      tell("");
    },
    feedback: (
      <>
        <Problem error={error} />
        {note && (
          <Alert role="status">
            <AlertDescription>{note}</AlertDescription>
          </Alert>
        )}
        {question && (
          <AlertDialog
            open
            onOpenChange={(open) => {
              if (!open) answer(false);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirm action</AlertDialogTitle>
                <AlertDialogDescription>{question.message}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => answer(true)}>Continue</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </>
    ),
  };
}
export function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <FormField className="min-w-0 gap-2">
      <FieldLabel className="flex-col items-stretch gap-2 text-[13px]">
        {title}
        {children}
      </FieldLabel>
    </FormField>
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
