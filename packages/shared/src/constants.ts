export const APP_NAME = "PaceSend";

export const MEDIA_LIMITS: Record<string, number> = {
  image: 5 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  audio: 16 * 1024 * 1024,
  document: 20 * 1024 * 1024,
};

export const MAX_MEDIA_REQUEST_BYTES = 21 * 1024 * 1024;

export type MediaKind = "image" | "video" | "audio" | "document";

export function mediaKindFromMime(mimeType: string): MediaKind {
  const m = (mimeType || "").toLowerCase().trim();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  return "document";
}

export function isMediaKind(value: string): value is MediaKind {
  return value === "image" || value === "video" || value === "audio" || value === "document";
}

export const JOB_MAX_ATTEMPTS = 4;
/** Delay before the next attempt, indexed by failed attempt number - 1. */
export const RETRY_BACKOFF_SECONDS = [30, 120, 600];
/** How long to wait before rechecking a paused item while the account is offline. */
export const DISCONNECTED_RECHECK_SECONDS = 300;
export const STALE_JOB_LOCK_SECONDS = 180;
export const RECEIPT_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 };

export const OPT_OUT_KEYWORDS = new Set([
  "stop",
  "stop all",
  "unsubscribe",
  "opt out",
  "optout",
  "remove me",
  "cancel",
  "end",
]);

export function isOptOutMessage(text: string): boolean {
  if (!text) return false;
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return OPT_OUT_KEYWORDS.has(normalized);
}

export const SCHEDULED_STATUSES = [
  "scheduled",
  "processing",
  "paused",
  "sent",
  "failed",
  "unknown",
  "canceled",
] as const;
export type ScheduledStatus = (typeof SCHEDULED_STATUSES)[number];

export const JOB_STATUSES = [
  "pending",
  "processing",
  "retry",
  "done",
  "failed",
  "unknown",
  "canceled",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const ACCOUNT_STATUSES = [
  "unpaired",
  "pairing",
  "connected",
  "disconnected",
  "paused",
  "error",
  "logged_out",
  "stream_replaced",
  "temp_banned",
  "client_outdated",
  "connect_failure",
  "archived",
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const MESSAGE_STATUSES = [
  "sending",
  "sent",
  "delivered",
  "read",
  "failed",
  "unknown",
  "received",
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export type MessageKind = "text" | MediaKind;

export type WorkspaceRole = "owner" | "admin" | "member";

export interface PlanLimits {
  maxAccounts: number;
  /** null means unlimited. */
  maxMessagesPerMonth: number | null;
  maxContacts: number;
  /** null means unlimited. */
  maxPendingScheduled?: number | null;
  /** Monthly Status posts. 0 means not included, null means unlimited. */
  maxStatusPostsPerMonth?: number | null;
  /** Monthly group posts. 0 means not included, null means unlimited. */
  maxGroupPostsPerMonth?: number | null;
}

export const PERMANENT_SEND_ERROR_CODES = new Set([
  "status_rejected",
  "invalid_request",
  "invalid_recipient",
  "invalid_phone",
  "unsupported_media_kind",
  "media_empty",
  "media_too_large",
  "recipient_opted_out",
  "media_missing",
  "account_unavailable",
]);

export function isConnectedStatus(status: string): boolean {
  return status === "connected";
}

export function accountStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    connected: "Connected",
    unpaired: "Not linked",
    pairing: "Pairing",
    disconnected: "Disconnected",
    paused: "Paused",
    error: "Error",
    logged_out: "Logged out",
    stream_replaced: "Replaced elsewhere",
    temp_banned: "Temporarily restricted",
    client_outdated: "Update required",
    connect_failure: "Connection failed",
    archived: "Archived",
  };
  return labels[status] ?? status;
}

export function scheduledStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    scheduled: "Scheduled",
    processing: "Sending",
    paused: "Paused",
    sent: "Sent",
    failed: "Failed",
    unknown: "Needs check",
    canceled: "Canceled",
  };
  return labels[status] ?? status;
}

export function messageStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    sending: "Sending",
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    failed: "Failed",
    unknown: "Outcome unknown",
    received: "Received",
  };
  return labels[status] ?? status;
}

/** Normalize a gateway tenant/session status into our account status set. */
export function normalizeGatewayStatus(raw: string | null | undefined): AccountStatus {
  switch ((raw || "").toLowerCase()) {
    case "connected":
      return "connected";
    case "pairing":
      return "pairing";
    case "disconnected":
      return "disconnected";
    case "paused":
      return "paused";
    case "error":
      return "error";
    case "logged_out":
      return "logged_out";
    case "stream_replaced":
      return "stream_replaced";
    case "temp_banned":
      return "temp_banned";
    case "client_outdated":
      return "client_outdated";
    case "connect_failure":
      return "connect_failure";
    case "unpaired":
    default:
      return "unpaired";
  }
}

export function statusTone(status: string): "green" | "amber" | "red" | "slate" | "blue" {
  if (["connected", "sent", "delivered", "read"].includes(status)) return "green";
  if (["scheduled", "pending", "pairing", "processing", "sending", "retry", "paused", "client_outdated"].includes(status)) return "amber";
  if (["failed", "unknown", "temp_banned", "logged_out", "stream_replaced", "error", "connect_failure", "disconnected"].includes(status)) return "red";
  if (["received"].includes(status)) return "blue";
  return "slate";
}
