export interface QueueLike {
  send(message: unknown, options?: { delaySeconds?: number }): Promise<void>;
}

export interface WorkerEnv {
  DATABASE_URL?: string;
  ENVIRONMENT?: string;
  WORKER_ID?: string;
  TICK_SECRET?: string;

  GATEWAY_URL?: string;
  GATEWAY_API_KEY?: string;
  GATEWAY_PROVIDER?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;

  JOBS_QUEUE?: QueueLike;
}
