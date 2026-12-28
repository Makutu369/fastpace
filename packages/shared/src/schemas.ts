import { z } from "zod";
import { DEFAULT_TIMEZONE } from "./timezone";

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v === "" ? undefined : v));

export const mediaFieldsSchema = z.object({
  mediaAssetId: z.string().uuid().optional(),
});

export const sendMessageSchema = z
  .object({
    accountId: z.string().uuid(),
    to: z.string().trim().min(3).max(80),
    text: optionalTrimmed(4096),
  })
  .and(mediaFieldsSchema);

export const createScheduledSchema = z
  .object({
    accountId: z.string().uuid(),
    to: z.string().trim().min(3).max(80),
    text: optionalTrimmed(4096),
    scheduledFor: z.string().datetime({ offset: true }).or(z.string().datetime()),
    timezone: z.string().trim().min(1).max(80).default(DEFAULT_TIMEZONE),
    idempotencyKey: optionalTrimmed(120),
  })
  .and(mediaFieldsSchema);

export const createContactSchema = z.object({
  phone: z.string().trim().min(3).max(80),
  name: optionalTrimmed(120),
  email: z.string().trim().email().max(200).optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v)),
  consentSource: optionalTrimmed(200),
  notes: optionalTrimmed(1000),
  optedOut: z.boolean().optional().default(false),
});

export const updateContactSchema = z.object({
  name: optionalTrimmed(120),
  email: z.string().trim().email().max(200).optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v)),
  consentSource: optionalTrimmed(200),
  notes: optionalTrimmed(1000),
  optedOut: z.boolean().optional(),
});

export const createAccountSchema = z.object({
  label: z.string().trim().min(2).max(80),
  phone: optionalTrimmed(40),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  timezone: z.string().trim().min(1).max(80).default(DEFAULT_TIMEZONE),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email().max(200),
  role: z.enum(["admin", "member"]).default("member"),
});

export const updateMemberSchema = z.object({
  role: z.enum(["admin", "member"]).optional(),
});

export const scheduleIdSchema = z.string().uuid();

export const checkoutSchema = z.object({
  planCode: z.string().trim().min(1).max(60),
  callbackUrl: z.string().url().max(500).optional(),
});

export const verifyPaymentSchema = z.object({
  reference: z.string().trim().min(3).max(200),
});
