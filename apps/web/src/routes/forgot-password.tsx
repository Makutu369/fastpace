import { createFileRoute } from "@tanstack/react-router";
import { Auth } from "../auth";
export const Route = createFileRoute("/forgot-password")({
  component: Auth,
  head: () => ({ meta: [{ title: "Forgot password · PaceSend" }] }),
});
