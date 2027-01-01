import { isDbQueryError, isTransientDbError } from "@fastpace/db";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, code = "bad_request", details?: Record<string, unknown>) {
  return new ApiError(400, code, message, details);
}
export function unauthorized(message = "Sign in to continue") {
  return new ApiError(401, "unauthorized", message);
}
export function forbidden(message = "You do not have access to this resource") {
  return new ApiError(403, "forbidden", message);
}
export function notFound(message = "Not found", code = "not_found") {
  return new ApiError(404, code, message);
}
export function conflict(message: string, code = "conflict", details?: Record<string, unknown>) {
  return new ApiError(409, code, message, details);
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { error: err.message, code: err.code, ...(err.details ? { details: err.details } : {}) },
      { status: err.status },
    );
  }
  // Database hiccups are reported as retryable, and the SQL/params stay in the logs
  // instead of being rendered in the dashboard.
  if (isDbQueryError(err) || isTransientDbError(err)) {
    console.error("Database error", err);
    return Response.json(
      {
        error: "We couldn't reach the database. Nothing is lost — please try again in a moment.",
        code: "db_unavailable",
      },
      { status: 503 },
    );
  }
  console.error("Unhandled API error", err);
  return Response.json(
    { error: "Something went wrong on our side. Please try again.", code: "internal_error" },
    { status: 500 },
  );
}
