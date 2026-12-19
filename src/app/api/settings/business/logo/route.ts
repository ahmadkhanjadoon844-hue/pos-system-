import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, ok, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const runtime = "nodejs";

const MAX_LOGO_SIZE = 1024 * 1024;
const LOGO_TYPES = {
  "image/jpeg": { extension: "jpg", signature: (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  "image/png": { extension: "png", signature: (bytes: Uint8Array) => bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 },
  "image/webp": { extension: "webp", signature: (bytes: Uint8Array) => bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 },
} as const;

export const POST = withAuth("branches.update", async (req: NextRequest, ctx) => {
  const formData = await req.formData();
  const branchId = resolveBranchId(ctx.user, String(formData.get("branchId") ?? ""));
  if (!branchId) throw new ApiError(400, "Choose a branch before uploading a logo");
  const file = formData.get("logo");
  if (!(file instanceof File)) throw new ApiError(400, "Choose a logo image to upload");
  if (file.size === 0 || file.size > MAX_LOGO_SIZE) {
    throw new ApiError(400, "Logo must be smaller than 1 MB");
  }
  const imageType = LOGO_TYPES[file.type as keyof typeof LOGO_TYPES];
  if (!imageType) throw new ApiError(400, "Only JPEG, PNG, and WebP logos are supported");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!imageType.signature(bytes)) throw new ApiError(400, "The uploaded file does not match its image type");

  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
  if (!branch) throw new ApiError(404, "Branch not found");

  const filename = `${randomUUID()}.${imageType.extension}`;
  const uploadDirectory = path.join(process.cwd(), "public", "uploads", "business-logos");
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, filename), bytes, { flag: "wx" });
  const logoUrl = `/uploads/business-logos/${filename}`;
  await prisma.branch.update({ where: { id: branchId }, data: { logoUrl } });
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "BusinessLogo",
    entityId: branch.id,
    after: { logoUrl },
    ...requestMeta(req),
  });
  return ok({ logoUrl }, { status: 201 });
});
