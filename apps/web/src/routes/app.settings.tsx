import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "../settings";
export const Route = createFileRoute("/app/settings")({
  component: Settings,
  head: () => ({ meta: [{ title: "Settings · PaceSend" }] }),
});
