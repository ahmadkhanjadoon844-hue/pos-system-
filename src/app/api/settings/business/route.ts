import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { businessSettingsSchema } from "@/lib/validation";

export const GET = withAuth(null, async (req: NextRequest, ctx) => {
  if (
    !hasPermission(ctx.user.permissions, "pos.access") &&
    !hasPermission(ctx.user.permissions, "branches.view") &&
    !hasPermission(ctx.user.permissions, "branches.update")
  ) {
    throw new ApiError(403, "You do not have permission to view POS business settings");
  }
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  if (!branchId) throw new ApiError(400, "Your user must be assigned to a branch to load POS settings");
  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true, name: true, address: true, phone: true, logoUrl: true },
  });
  if (!branch) throw new ApiError(404, "Branch not found");
  return ok(branch);
});

export const PATCH = withAuth("branches.update", async (req: NextRequest, ctx) => {
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  if (!branchId) throw new ApiError(400, "Choose a branch before saving POS settings");
  const input = await parseJson(req, businessSettingsSchema);
  const existing = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!existing) throw new ApiError(404, "Branch not found");
  const branch = await prisma.branch.update({
    where: { id: branchId },
    data: {
      name: input.name,
      address: input.address,
      phone: input.phone,
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
    },
    select: { id: true, name: true, address: true, phone: true, logoUrl: true },
  });
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "BusinessSettings",
    entityId: branch.id,
    before: { name: existing.name, address: existing.address, phone: existing.phone, logoUrl: existing.logoUrl },
    after: branch,
    ...requestMeta(req),
  });
  return ok(branch);
});
