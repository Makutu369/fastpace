import { createFileRoute } from "@tanstack/react-router";
import { Queue } from "../delivery";
export const Route = createFileRoute("/app/queue")({
  component: Queue,
  head: () => ({ meta: [{ title: "Queue · PaceSend" }] }),
});
