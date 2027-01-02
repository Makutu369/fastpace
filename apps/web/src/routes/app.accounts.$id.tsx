import { createFileRoute } from "@tanstack/react-router";
import { NumberDetail } from "../accounts";
export const Route = createFileRoute("/app/accounts/$id")({
  component: NumberDetail,
  head: () => ({ meta: [{ title: "Number settings · PaceSend" }] }),
});
