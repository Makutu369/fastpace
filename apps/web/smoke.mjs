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

test("Better Auth accepts the Numbers callback on this host", async () => {
  // Omit credentials so validation stops the request before any login attempt.
  const response = await fetch(new URL("/api/auth/sign-in/email", origin), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(origin).origin },
    body: JSON.stringify({ callbackURL: new URL("/app/accounts", origin).href }),
  });
  const { code } = await response.json();
  assert.equal(code, "VALIDATION_ERROR");
  assert.equal(response.status, 400);
});

test("adding a number requires a signed-in workspace", async () => {
  const response = await fetch(new URL("/api/v1/accounts", origin), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "unauthorized");
});
