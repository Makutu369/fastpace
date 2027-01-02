import { createFileRoute } from "@tanstack/react-router";
import { Contacts } from "../contacts";
export const Route = createFileRoute("/app/contacts")({
  component: Contacts,
  head: () => ({ meta: [{ title: "Contacts · PaceSend" }] }),
});
