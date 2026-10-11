import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { roleCreateSchema } from "@/lib/validation";
import { ApiError, created, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("roles.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const where = q ? { name: { contains: q } } : {};

  const roles = await prisma.role.findMany({
    where,
    orderBy: { name: "asc" },
    include: {
      permissions: { include: { permission: { select: { key: true, module: true, action: true } } } },
      _count: { select: { users: true } },
    },
  });

  return ok(
    roles.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      userCount: role._count.users,
      permissions: role.permissions.map((rp) => rp.permission.key),
    })),
  );
});

export const POST = withAuth("roles.create", async (req, ctx) => {
  const input = await parseJson(req, roleCreateSchema);

  if (input.permissions.length > 0) {
    const found = await prisma.permission.count({ where: { key: { in: input.permissions } } });
    if (found !== input.permissions.length) throw new ApiError(400, "One or more permissions are invalid");
  }

  const role = await prisma.$transaction(async (tx) => {
    const created = await tx.role.create({
      data: { name: input.name, description: input.description, isSystem: false },
    });
    if (input.permissions.length > 0) {
      const permissions = await tx.permission.findMany({
        where: { key: { in: input.permissions } },
        select: { id: true },
      });
      await tx.rolePermission.createMany({
        data: permissions.map((permission) => ({ roleId: created.id, permissionId: permission.id })),
      });
    }
    return created;
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Role",
    entityId: role.id,
    after: { name: role.name, permissions: input.permissions },
    ...meta,
  });

  return created(role);
});
