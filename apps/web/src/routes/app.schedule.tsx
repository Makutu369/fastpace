import { createFileRoute } from "@tanstack/react-router";
import { Composer } from "../composer";
export const Route = createFileRoute("/app/schedule")({
  component: Composer,
  head: () => ({ meta: [{ title: "New post · PaceSend" }] }),
});
