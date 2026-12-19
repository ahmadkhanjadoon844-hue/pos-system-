import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { ApiError, ok, withAuth } from "@/lib/api";
import { hasPermission } from "@/lib/rbac";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const IMAGE_TYPES = {
  "image/jpeg": { extension: "jpg", signature: (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  "image/png": { extension: "png", signature: (bytes: Uint8Array) => bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 },
  "image/webp": { extension: "webp", signature: (bytes: Uint8Array) => bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 },
} as const;

export const POST = withAuth(null, async (req: NextRequest, ctx) => {
  if (!hasPermission(ctx.user.permissions, "products.create") && !hasPermission(ctx.user.permissions, "products.update")) {
    throw new ApiError(403, "You do not have permission to upload product images");
  }

  const formData = await req.formData();
  const file = formData.get("image");
  if (!(file instanceof File)) throw new ApiError(400, "Choose an image to upload");
  if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
    throw new ApiError(400, "Image must be smaller than 5 MB");
  }

  const imageType = IMAGE_TYPES[file.type as keyof typeof IMAGE_TYPES];
  if (!imageType) throw new ApiError(400, "Only JPEG, PNG, and WebP images are supported");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!imageType.signature(bytes)) throw new ApiError(400, "The uploaded file does not match its image type");

  const filename = `${randomUUID()}.${imageType.extension}`;
  const uploadDirectory = path.join(process.cwd(), "public", "uploads", "products");
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, filename), bytes, { flag: "wx" });

  return ok({ imageUrl: `/uploads/products/${filename}` }, { status: 201 });
});
