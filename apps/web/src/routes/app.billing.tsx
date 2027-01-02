import { createFileRoute } from "@tanstack/react-router";
import { Billing } from "../settings";
export const Route = createFileRoute("/app/billing")({
  component: Billing,
  head: () => ({ meta: [{ title: "Billing · PaceSend" }] }),
});
