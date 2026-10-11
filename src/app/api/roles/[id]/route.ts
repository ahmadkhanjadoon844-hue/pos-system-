import prisma from "@/lib/db";
import { roleUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { ROLE_ADMIN } from "@/lib/rbac";

export const PATCH = withAuth("roles.update", async (req, ctx) => {
  const input = await parseJson(req, roleUpdateSchema);
  const existing = await prisma.role.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Role not found");

  // The Admin role is protected from modification to prevent lockout / escalation.
  if (existing.name === ROLE_ADMIN) {
    throw new ApiError(400, "The Admin role cannot be modified");
  }

  const role = await prisma.$transaction(async (tx) => {
    await tx.role.update({
      where: { id: ctx.params.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
    });

    if (input.permissions) {
      const found = await tx.permission.count({ where: { key: { in: input.permissions } } });
      if (found !== input.permissions.length) {
        throw new ApiError(400, "One or more permissions are invalid");
      }
      await tx.rolePermission.deleteMany({ where: { roleId: ctx.params.id } });
      const permissions = await tx.permission.findMany({
        where: { key: { in: input.permissions } },
        select: { id: true },
      });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((permission) => ({
            roleId: ctx.params.id,
            permissionId: permission.id,
          })),
        });
      }
    }

    return tx.role.findUniqueOrThrow({
      where: { id: ctx.params.id },
      include: { permissions: { include: { permission: { select: { key: true } } } } },
    });
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Role",
    entityId: role.id,
    before: { name: existing.name },
    after: { name: role.name, permissions: role.permissions.length },
    ...meta,
  });

  return ok(role);
});

export const DELETE = withAuth("roles.delete", async (req, ctx) => {
  try {
    const existing = await prisma.role.findUnique({
      where: { id: ctx.params.id },
      include: { _count: { select: { users: true } } },
    });
    if (!existing) throw new ApiError(404, "Role not found");
    if (existing.isSystem) throw new ApiError(400, "System roles cannot be deleted");
    if (existing._count.users > 0) {
      throw new ApiError(409, "Cannot delete a role that is assigned to users");
    }
    await prisma.role.delete({ where: { id: ctx.params.id } });
    const meta = requestMeta(req);
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "DELETE",
      entity: "Role",
      entityId: ctx.params.id,
      before: { name: existing.name },
      ...meta,
    });
    return ok({ success: true });
  } catch (error) {
    return handleError(error);
  }
});
