import { createFileRoute } from "@tanstack/react-router";
import { Docs } from "../public";
export const Route = createFileRoute("/docs")({
  component: Docs,
  head: () => ({ meta: [{ title: "Documentation · PaceSend" }] }),
});
