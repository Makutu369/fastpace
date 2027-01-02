import { createFileRoute } from "@tanstack/react-router";
import { Status } from "../delivery";
export const Route = createFileRoute("/app/status")({
  component: Status,
  head: () => ({ meta: [{ title: "Status · PaceSend" }] }),
});
