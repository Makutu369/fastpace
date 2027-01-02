import { createFileRoute } from "@tanstack/react-router";
import { Accounts } from "../accounts";
export const Route = createFileRoute("/app/accounts/")({
  component: Accounts,
  head: () => ({ meta: [{ title: "WhatsApp numbers · PaceSend" }] }),
});
