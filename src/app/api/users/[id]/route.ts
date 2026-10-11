import prisma from "@/lib/db";
import { userUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";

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

export const GET = withAuth("users.view", async (_req, ctx) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: ctx.params.id }, select: publicSelect });
    if (!user) throw new ApiError(404, "User not found");
    return ok(user);
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("users.update", async (req, ctx) => {
  const input = await parseJson(req, userUpdateSchema);
  const existing = await prisma.user.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "User not found");

  // Prevent self-deactivation and self role changes (avoids lockout / privilege loss).
  if (ctx.params.id === ctx.user.id) {
    if (input.isActive === false) throw new ApiError(400, "You cannot deactivate your own account");
    if (input.roleId && input.roleId !== existing.roleId) {
      throw new ApiError(400, "You cannot change your own role");
    }
  }

  if (input.roleId) {
    const role = await prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) throw new ApiError(400, "Role not found");
  }

  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.email !== undefined) data.email = input.email.toLowerCase();
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.roleId !== undefined) data.roleId = input.roleId;
  if (input.branchId !== undefined) data.branchId = input.branchId;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.password) data.passwordHash = await hashPassword(input.password);

  const user = await prisma.user.update({ where: { id: ctx.params.id }, data, select: publicSelect });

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
  const existing = await prisma.user.findUnique({
    where: { id: ctx.params.id },
    include: { role: true },
  });
  if (!existing) throw new ApiError(404, "User not found");

  // Protect against removing the last administrator.
  if (existing.role.name === "Admin") {
    const adminCount = await prisma.user.count({ where: { role: { name: "Admin" } } });
    if (adminCount <= 1) throw new ApiError(400, "Cannot delete the last administrator");
  }

  // Deactivate rather than hard-delete to preserve the audit trail.
  const user = await prisma.user.update({
    where: { id: ctx.params.id },
    data: { isActive: false },
    select: publicSelect,
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "User",
    entityId: user.id,
    before: { name: existing.name, email: existing.email },
    after: { isActive: false },
    ...meta,
  });

  return ok({ success: true });
});
