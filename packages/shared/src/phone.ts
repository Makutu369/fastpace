export class PhoneError extends Error {
  code = "invalid_phone";
  constructor(message: string) {
    super(message);
    this.name = "PhoneError";
  }
}

/**
 * Normalize a phone number to E.164. Handles international numbers with "+" or
 * "00", Nigerian local numbers starting with "0", and bare national numbers.
 */
export function normalizePhone(raw: string, defaultCountryCode = ""): string {
  if (typeof raw !== "string") throw new PhoneError("Phone number is required");
  const trimmed = raw.trim();
  if (!trimmed) throw new PhoneError("Phone number is required");
  if (/[a-zA-Z]/.test(trimmed)) throw new PhoneError("Phone number contains letters");

  let digits = trimmed.replace(/[^\d]/g, "");
  if (trimmed.startsWith("+")) {
    // keep digits as international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11 && defaultCountryCode) {
    digits = defaultCountryCode + digits.slice(1);
  } else if (digits.length === 10 && defaultCountryCode) {
    digits = defaultCountryCode + digits;
  }

  digits = digits.replace(/^0+/, "");
  if (digits.length < 8 || digits.length > 15) {
    throw new PhoneError("Enter a valid phone number with country code (8–15 digits)");
  }
  return `+${digits}`;
}

const DIAL_CODES: Record<string, string> = {
  NG: "234",
  GH: "233",
  KE: "254",
  ZA: "27",
  TZ: "255",
  UG: "256",
  US: "1",
  CA: "1",
  GB: "44",
};

/** Default international dial code (without +) for a workspace country. */
export function dialCodeForCountry(country: string | null | undefined): string {
  if (!country) return "";
  return DIAL_CODES[country.toUpperCase()] ?? "";
}

/** Digits-only form expected by the WhatsApp gateway. */
export function phoneDigits(e164: string): string {
  return e164.replace(/[^\d]/g, "");
}

/** Human-friendly display, e.g. +234 801 234 5678. */
export function formatPhone(e164: string): string {
  const digits = phoneDigits(e164);
  if (digits.startsWith("234") && digits.length === 13) {
    return `+234 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return `+${digits}`;
}

/** Convert a WhatsApp JID ("2348012345678@s.whatsapp.net") to E.164 when possible. */
export function jidToPhone(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const user = jid.split("@")[0]?.split(":")[0] ?? "";
  const digits = user.replace(/[^\d]/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return `+${digits}`;
}
