import { createFileRoute } from "@tanstack/react-router";
import { Pricing } from "../public";
export const Route = createFileRoute("/pricing")({
  component: Pricing,
  head: () => ({ meta: [{ title: "Pricing · PaceSend" }] }),
});
