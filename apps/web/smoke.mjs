import assert from "node:assert/strict";
import { test } from "node:test";

const origin = process.env.WEB_ORIGIN || "http://localhost:5173";
for (const path of ["/", "/pricing", "/docs", "/login", "/signup", "/forgot-password", "/reset-password",
  "/invite/example", "/app", "/app/schedule", "/app/queue", "/app/status", "/app/history",
  "/app/contacts", "/app/accounts", "/app/accounts/example", "/app/billing", "/app/settings"]) {
  test("GET " + path, async () => {
    const res = await fetch(new URL(path, origin), { headers: { accept: "text/html" } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") || "", /text\/html/);
    const html = await res.text();
    assert.match(html, /<title[^>]*>[^<]*PaceSend/i);
    if (path === "/") assert.match(html, /Schedule messages/);
  });
}
test("public pricing API", async () => {
  const response = await fetch(new URL("/api/v1/plans", origin));
  assert.equal(response.status, 200);
  const {plans} = await response.json();
  assert.ok(plans.some(plan => plan.code === "free"));
});
