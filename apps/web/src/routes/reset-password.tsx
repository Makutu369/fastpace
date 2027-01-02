import { createFileRoute } from "@tanstack/react-router";
import { Auth } from "../auth";
export const Route = createFileRoute("/reset-password")({
  component: Auth,
  ssr: false,
  head: () => ({ meta: [{ title: "Reset password · PaceSend" }] }),
});
