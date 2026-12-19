import prisma from "@/lib/db";
import { userUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

const publicSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  role: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
} as const;

export const GET = withAuth("users.view", async (req, ctx) => {
  try {
    const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
    const user = await prisma.user.findFirst({
      where: { id: ctx.params.id, ...(branchId ? { branchId } : {}) },
      select: publicSelect,
    });
    if (!user) throw new ApiError(404, "User not found");
    return ok(user);
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("users.update", async (req, ctx) => {
  const input = await parseJson(req, userUpdateSchema);
  const branchScope = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  const existing = await prisma.user.findFirst({
    where: { id: ctx.params.id, ...(branchScope ? { branchId: branchScope } : {}) },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });
  if (!existing) throw new ApiError(404, "User not found");

  // Prevent self-deactivation and self role changes (avoids lockout / privilege loss).
  if (ctx.params.id === ctx.user.id) {
    if (input.isActive === false) throw new ApiError(400, "You cannot deactivate your own account");
    if (input.roleId && input.roleId !== existing.roleId) {
      throw new ApiError(400, "You cannot change your own role");
    }
  }

  let effectiveRole = existing.role;
  if (input.roleId) {
    const role = await prisma.role.findUnique({
      where: { id: input.roleId },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new ApiError(400, "Role not found");
    effectiveRole = role;
  }
  const effectiveBranchId = input.branchId === undefined
    ? existing.branchId
    : resolveBranchId(ctx.user, input.branchId);
  const effectivePermissions = effectiveRole.permissions.map(({ permission }) => permission.key);
  if (!hasPermission(effectivePermissions, "branches.update") && !effectiveBranchId) {
    throw new ApiError(400, "A branch must be assigned to this user");
  }

  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.email !== undefined) data.email = input.email.toLowerCase();
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.roleId !== undefined) data.roleId = input.roleId;
  if (input.branchId !== undefined) data.branchId = effectiveBranchId;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.password) data.passwordHash = await hashPassword(input.password);

  const updatedCount = await prisma.user.updateMany({
    where: { id: ctx.params.id, ...(branchScope ? { branchId: branchScope } : {}) },
    data,
  });
  if (updatedCount.count !== 1) throw new ApiError(404, "User not found");
  const user = await prisma.user.findUnique({ where: { id: ctx.params.id }, select: publicSelect });
  if (!user) throw new ApiError(404, "User not found");

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "User",
    entityId: user.id,
    before: { name: existing.name, isActive: existing.isActive, roleId: existing.roleId },
    after: { name: user.name, isActive: user.isActive, roleId: user.role.id },
    ...meta,
  });

  return ok(user);
});

export const DELETE = withAuth("users.delete", async (req, ctx) => {
  if (ctx.params.id === ctx.user.id) {
    throw new ApiError(400, "You cannot delete your own account");
  }
  const branchScope = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  const existing = await prisma.user.findFirst({
    where: { id: ctx.params.id, ...(branchScope ? { branchId: branchScope } : {}) },
    include: { role: true },
  });
  if (!existing) throw new ApiError(404, "User not found");

  // Protect against removing the last administrator.
  if (existing.role.name === "Admin") {
    const adminCount = await prisma.user.count({ where: { role: { name: "Admin" } } });
    if (adminCount <= 1) throw new ApiError(400, "Cannot delete the last administrator");
  }

  // Deactivate rather than hard-delete to preserve the audit trail.
  const deactivated = await prisma.user.updateMany({
    where: { id: ctx.params.id, ...(branchScope ? { branchId: branchScope } : {}) },
    data: { isActive: false },
  });
  if (deactivated.count !== 1) throw new ApiError(404, "User not found");

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "User",
    entityId: ctx.params.id,
    before: { name: existing.name, email: existing.email },
    after: { isActive: false },
    ...meta,
  });

  return ok({ success: true });
});
