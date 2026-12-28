export interface R2ObjectBodyLike {
  body: ReadableStream;
  arrayBuffer(): Promise<ArrayBuffer>;
  size?: number;
  httpMetadata?: { contentType?: string };
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | Blob | string,
    options?: { httpMetadata?: { contentType?: string; contentDisposition?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string | string[]): Promise<void>;
}

export interface QueueLike {
  send(message: unknown, options?: { delaySeconds?: number }): Promise<void>;
  sendBatch?(messages: { body: unknown }[]): Promise<void>;
}

export interface HyperdriveLike {
  connectionString: string;
}

export interface Env {
  HYPERDRIVE?: HyperdriveLike;
  DATABASE_URL?: string;
  BETTER_AUTH_SECRET: string;
  /** Public origin users visit, e.g. https://app.fastpace.ng (Better Auth base URL). */
  BETTER_AUTH_URL: string;
  /** Public base URL of this API Worker, used by the gateway for webhooks. */
  API_PUBLIC_URL?: string;
  APP_URL?: string;
  ENVIRONMENT?: string;

  GATEWAY_URL?: string;
  GATEWAY_API_KEY?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
  GATEWAY_WEBHOOK_SECRET?: string;

  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  REQUIRE_EMAIL_VERIFICATION?: string;

  PAYSTACK_SECRET_KEY?: string;
  PAYSTACK_API_URL?: string;

  MEDIA_BUCKET?: R2BucketLike;
  JOBS_QUEUE?: QueueLike;
}
