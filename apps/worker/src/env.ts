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
}

export interface HyperdriveLike {
  connectionString: string;
}

export interface WorkerEnv {
  HYPERDRIVE?: HyperdriveLike;
  DATABASE_URL?: string;
  ENVIRONMENT?: string;
  WORKER_ID?: string;
  TICK_SECRET?: string;

  GATEWAY_URL?: string;
  GATEWAY_API_KEY?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;

  MEDIA_BUCKET?: R2BucketLike;
  JOBS_QUEUE?: QueueLike;
}
