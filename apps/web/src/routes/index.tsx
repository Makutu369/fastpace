import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../public";
export const Route = createFileRoute("/")({
  component: Home,
  head: () => ({ meta: [{ title: "WhatsApp scheduling · PaceSend" }] }),
});
