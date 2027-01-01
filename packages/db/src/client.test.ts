import { describe, expect, it } from "vitest";
import { isDbQueryError, isTransientDbError } from "./client";

describe("isTransientDbError", () => {
  it("detects a fetch failure raised while opening a Neon connection", () => {
    const err = new Error("Error connecting to database", {
      cause: new TypeError("fetch failed"),
    });
    expect(isTransientDbError(err)).toBe(true);
  });

  it("detects connection timeouts and refused sockets", () => {
    expect(isTransientDbError(Object.assign(new Error("boom"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(isTransientDbError(new Error("Connection timeout"))).toBe(true);
  });

  it("leaves mid-query drops and logic errors alone", () => {
    expect(isTransientDbError(new Error("Connection terminated unexpectedly"))).toBe(false);
    expect(isTransientDbError(new Error('duplicate key value violates unique constraint "plans_pkey"'))).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
  });
});

describe("isDbQueryError", () => {
  it("recognises Drizzle's wrapped query errors", () => {
    const err = new Error('Failed query: select 1\nparams: ');
    err.name = "DrizzleQueryError";
    expect(isDbQueryError(err)).toBe(true);
    expect(isDbQueryError(new Error("Failed query: select 1"))).toBe(true);
  });

  it("ignores ordinary errors", () => {
    expect(isDbQueryError(new Error("Not found"))).toBe(false);
    expect(isDbQueryError("Failure")).toBe(false);
  });
});
