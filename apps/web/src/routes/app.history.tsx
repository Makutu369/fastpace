import { createFileRoute } from "@tanstack/react-router";
import { History } from "../delivery";
export const Route = createFileRoute("/app/history")({
  component: History,
  head: () => ({ meta: [{ title: "History · PaceSend" }] }),
});
