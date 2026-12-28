function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacHex(secret: string, body: string, hash: "SHA-256" | "SHA-512" = "SHA-256"): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return toHex(sig);
}

/** Verify `X-WA-Signature: sha256=<hex>` over the raw body. */
export async function verifyGatewaySignature(secret: string, rawBody: string, header: string | null): Promise<boolean> {
  if (!secret || !header) return false;
  const expected = `sha256=${await hmacHex(secret, rawBody, "SHA-256")}`;
  return timingSafeEqualString(expected, header.trim().toLowerCase());
}

/** Verify Paystack's `x-paystack-signature` (HMAC SHA-512 hex of raw body). */
export async function verifyPaystackSignature(secret: string, rawBody: string, header: string | null): Promise<boolean> {
  if (!secret || !header) return false;
  const expected = await hmacHex(secret, rawBody, "SHA-512");
  return timingSafeEqualString(expected, header.trim().toLowerCase());
}

export function randomToken(bytes = 24): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}
