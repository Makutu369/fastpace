import { createFileRoute } from "@tanstack/react-router";
import { Shell } from "../shell";
export const Route = createFileRoute("/app")({
  component: Shell,
  ssr: false,
  head: () => ({ meta: [{ title: "Workspace · PaceSend" }] }),
});
