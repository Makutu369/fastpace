import type { MediaEnv } from "@fastpace/shared";

export interface QueueLike {
  send(message: unknown, options?: { delaySeconds?: number }): Promise<void>;
  sendBatch?(messages: { body: unknown }[]): Promise<void>;
}

export interface Env extends MediaEnv {
  DATABASE_URL?: string;
  BETTER_AUTH_SECRET: string;
  /** Public origin users visit, e.g. https://app.fastpace.ng (Better Auth base URL). */
  BETTER_AUTH_URL: string;
  /** Public base URL of this API Worker, used by the gateway for webhooks. */
  API_PUBLIC_URL?: string;
  APP_URL?: string;
  PREVIOUS_APP_URLS?: string;
  ENVIRONMENT?: string;

  GATEWAY_URL?: string;
  GATEWAY_API_KEY?: string;
  GATEWAY_PROVIDER?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
  GATEWAY_WEBHOOK_SECRET?: string;

  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  REQUIRE_EMAIL_VERIFICATION?: string;

  PAYSTACK_SECRET_KEY?: string;
  PAYSTACK_API_URL?: string;
  /** Set to "true" once the Paystack account has the Card channel enabled; Paystack subscriptions require it. */
  PAYSTACK_SUBSCRIPTIONS?: string;

  JOBS_QUEUE?: QueueLike;
}
