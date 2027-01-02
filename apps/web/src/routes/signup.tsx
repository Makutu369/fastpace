import { createFileRoute } from "@tanstack/react-router";
import { Auth } from "../auth";
export const Route = createFileRoute("/signup")({
  component: Auth,
  ssr: false,
  head: () => ({ meta: [{ title: "Sign up · PaceSend" }] }),
});
