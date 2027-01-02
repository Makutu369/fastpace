import { createFileRoute } from "@tanstack/react-router";
import { Overview } from "../overview";
export const Route = createFileRoute("/app/")({
  component: Overview,
  head: () => ({ meta: [{ title: "Overview · PaceSend" }] }),
});
