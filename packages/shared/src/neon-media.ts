import { AwsClient } from "aws4fetch";

export interface MediaEnv {
  NEON_STORAGE_ENDPOINT?: string;
  NEON_STORAGE_REGION?: string;
  NEON_STORAGE_ID?: string;
  NEON_STORAGE_SECRET?: string;
}

export function neonMedia(env: MediaEnv) {
  const { NEON_STORAGE_ENDPOINT: endpoint, NEON_STORAGE_REGION: region,
    NEON_STORAGE_ID: accessKeyId, NEON_STORAGE_SECRET: secretAccessKey } = env;
  if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
    throw new Error("Neon media storage is not configured");
  }
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region, retries: 2 });
  async function request(key: string, method: "GET" | "PUT" | "DELETE", body?: ArrayBuffer, mime?: string) {
    if (!/^ws\/[a-f0-9-]+\/[a-zA-Z0-9_.-]+$/.test(key) || key.endsWith("/..") || key.endsWith("/.")) {
      throw new Error("Invalid workspace media key");
    }
    // Workers supports manual redirects without an opt-in flag. Reject 3xx
    // below so signed storage requests never follow a redirect.
    const res = await client.fetch(endpoint + "/media/" + key, {
      method, body, redirect: "manual", signal: AbortSignal.timeout(30000),
      headers: mime ? { "Content-Type": mime } : {},
    });
    if (res.status === 404 && method !== "PUT") return null;
    if (!res.ok) throw new Error("Neon media " + method + " failed (" + res.status + ")");
    return res;
  }
  return {
    async put(key: string, body: ArrayBuffer, mime: string) {
      await request(key, "PUT", body, mime);
    },
    async get(key: string) { return request(key, "GET"); },
    async delete(key: string) { await request(key, "DELETE"); },
  };
}
