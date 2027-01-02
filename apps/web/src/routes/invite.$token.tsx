import { createFileRoute } from "@tanstack/react-router";
import { Auth } from "../auth";
export const Route = createFileRoute("/invite/$token")({
  component: Auth,
  ssr: false,
  head: () => ({ meta: [{ title: "Join workspace · PaceSend" }] }),
});
