import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

interface LocalObject {
  body: ReadableStream;
  size: number;
  httpMetadata: { contentType: string };
  arrayBuffer(): Promise<ArrayBuffer>;
}

/**
 * Filesystem-backed stand-in for a Cloudflare R2 bucket, used by the local
 * Node dev server and integration tests. Not for production use.
 */
export class LocalR2Bucket {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = path.resolve(dir);
  }

  private fileFor(key: string): string {
    const safe = key.replace(/[^a-zA-Z0-9._/-]/g, "_").replace(/\.{2,}/g, "_");
    return path.join(this.dir, safe);
  }

  async put(
    key: string,
    value: ArrayBuffer | ReadableStream | Blob | string | Uint8Array,
    options?: { httpMetadata?: { contentType?: string; contentDisposition?: string } },
  ): Promise<{ key: string; size: number }> {
    const file = this.fileFor(key);
    await mkdir(path.dirname(file), { recursive: true });
    let buf: Buffer;
    if (typeof value === "string") {
      buf = Buffer.from(value);
    } else if (value instanceof ArrayBuffer) {
      buf = Buffer.from(value);
    } else if (ArrayBuffer.isView(value)) {
      buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    } else if (typeof Blob !== "undefined" && value instanceof Blob) {
      buf = Buffer.from(await value.arrayBuffer());
    } else {
      const reader = (value as ReadableStream<Uint8Array>).getReader();
      const chunks: Uint8Array[] = [];
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        if (chunk) chunks.push(chunk);
      }
      buf = Buffer.concat(chunks);
    }
    await writeFile(file, buf);
    await writeFile(
      `${file}.meta.json`,
      JSON.stringify({ contentType: options?.httpMetadata?.contentType ?? "application/octet-stream", size: buf.length }),
    );
    return { key, size: buf.length };
  }

  async get(key: string): Promise<LocalObject | null> {
    const file = this.fileFor(key);
    try {
      const [buf, metaRaw] = await Promise.all([
        readFile(file),
        readFile(`${file}.meta.json`, "utf8").catch(() => "{}"),
      ]);
      let meta: { contentType?: string } = {};
      try {
        meta = JSON.parse(metaRaw);
      } catch {
        meta = {};
      }
      const bytes = new Uint8Array(buf);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
      return {
        body,
        size: buf.length,
        httpMetadata: { contentType: meta.contentType || "application/octet-stream" },
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw err;
    }
  }

  async delete(keys: string | string[]): Promise<void> {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      const file = this.fileFor(key);
      await rm(file, { force: true });
      await rm(`${file}.meta.json`, { force: true });
    }
  }
}
