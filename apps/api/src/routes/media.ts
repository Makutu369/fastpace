import { and, eq } from "drizzle-orm";
import * as schema from "@fastpace/db/schema";
import { MEDIA_LIMITS, mediaKindFromMime, isMediaKind } from "@fastpace/shared";
import { z } from "zod";
import { createApp, requireAuth, requireWorkspace, type AppContext } from "../context";
import { ApiError, badRequest, notFound } from "../errors";
import { logAudit } from "../services/audit";

const app = createApp();
app.use("*", requireAuth, requireWorkspace);

interface UploadedFileLike {
  name?: string;
  type?: string;
  size?: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

function isFileLike(value: unknown): value is UploadedFileLike {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as UploadedFileLike).arrayBuffer === "function" &&
    typeof (value as UploadedFileLike).size === "number"
  );
}

function safeExtension(filename: string, mime: string): string {
  const match = /\.([a-zA-Z0-9]{1,10})$/.exec(filename || "");
  if (match) return `.${match[1].toLowerCase()}`;
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "audio/mpeg": ".mp3",
    "audio/ogg": ".ogg",
    "application/pdf": ".pdf",
  };
  return map[(mime || "").toLowerCase()] ?? ".bin";
}

function sanitizeFilename(name: string): string {
  const cleaned = (name || "attachment").replace(/[\\/\u0000-\u001f]/g, "_").trim();
  return (cleaned || "attachment").slice(0, 180);
}

app.post("/", async (c) => {
  const bucket = c.env.MEDIA_BUCKET;
  if (!bucket) throw new ApiError(503, "media_not_configured", "Media storage is not configured (MEDIA_BUCKET binding missing).");
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    throw badRequest("Upload the file as multipart/form-data with a 'file' field.", "invalid_upload");
  }
  const file = form.get("file");
  if (!isFileLike(file)) throw badRequest("Attach a file to upload.", "media_missing");
  const size = Number(file.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) throw badRequest("The attached file is empty.", "media_empty");
  const mime = (file.type || "application/octet-stream").toLowerCase().slice(0, 150);
  const requestedKind = String(form.get("kind") || "").trim().toLowerCase();
  const kind = isMediaKind(requestedKind) ? requestedKind : mediaKindFromMime(mime);
  const maxBytes = MEDIA_LIMITS[kind] ?? MEDIA_LIMITS.document;
  if (size > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new ApiError(400, "media_too_large", `This ${kind} is too large. The limit is ${mb} MB.`, { maxBytes, kind });
  }
  const filename = sanitizeFilename(file.name || "attachment");
  const key = `ws/${c.var.workspace.id}/${crypto.randomUUID()}${safeExtension(filename, mime)}`;
  const bytes = await file.arrayBuffer();
  await bucket.put(key, bytes, { httpMetadata: { contentType: mime } });

  const [asset] = await c.var.db
    .insert(schema.mediaAssets)
    .values({
      workspaceId: c.var.workspace.id,
      key,
      filename,
      mimeType: mime,
      kind,
      size,
      uploadedBy: c.var.user.id,
    })
    .returning();

  await logAudit(c.var.db, {
    workspaceId: c.var.workspace.id,
    actorUserId: c.var.user.id,
    action: "media.uploaded",
    targetType: "media_asset",
    targetId: asset.id,
    metadata: { kind, size, filename },
  });

  return c.json(
    {
      asset: {
        id: asset.id,
        filename: asset.filename,
        mimeType: asset.mimeType,
        kind: asset.kind,
        size: asset.size,
        createdAt: asset.createdAt,
      },
    },
    201,
  );
});

async function loadAsset(c: AppContext, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("File not found", "media_not_found");
  const rows = await c.var.db
    .select()
    .from(schema.mediaAssets)
    .where(and(eq(schema.mediaAssets.id, id), eq(schema.mediaAssets.workspaceId, c.var.workspace.id)))
    .limit(1);
  if (!rows[0]) throw notFound("File not found", "media_not_found");
  return rows[0];
}

app.get("/:id", async (c) => {
  const asset = await loadAsset(c, c.req.param("id"));
  const bucket = c.env.MEDIA_BUCKET;
  if (!bucket) throw new ApiError(503, "media_not_configured", "Media storage is not configured");
  const object = await bucket.get(asset.key);
  if (!object) throw notFound("File not found in storage", "media_not_found");
  const headers = new Headers();
  headers.set("Content-Type", asset.mimeType);
  headers.set("Content-Length", String(asset.size));
  headers.set("Content-Disposition", `inline; filename="${asset.filename.replace(/"/g, "")}"`);
  headers.set("Cache-Control", "private, max-age=3600");
  return new Response(object.body, { status: 200, headers });
});

app.get("/:id/download", async (c) => {
  const asset = await loadAsset(c, c.req.param("id"));
  const bucket = c.env.MEDIA_BUCKET;
  if (!bucket) throw new ApiError(503, "media_not_configured", "Media storage is not configured");
  const object = await bucket.get(asset.key);
  if (!object) throw notFound("File not found in storage", "media_not_found");
  const headers = new Headers();
  headers.set("Content-Type", asset.mimeType);
  headers.set("Content-Disposition", `attachment; filename="${asset.filename.replace(/"/g, "")}"`);
  headers.set("Cache-Control", "private, max-age=3600");
  return new Response(object.body, { status: 200, headers });
});

export default app;
