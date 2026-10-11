import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { userCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";

export const GET = withAuth("users.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const roleId = sp.get("roleId");
  const active = sp.get("isActive");

  const where = {
    ...(q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }] } : {}),
    ...(roleId ? { roleId } : {}),
    ...(active ? { isActive: active === "true" } : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("users.create", async (req, ctx) => {
  const input = await parseJson(req, userCreateSchema);

  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role) throw new ApiError(400, "Role not found");

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash,
      phone: input.phone,
      roleId: input.roleId,
      branchId: input.branchId,
      isActive: input.isActive ?? true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      role: { select: { id: true, name: true } },
      branch: { select: { id: true, name: true } },
    },
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "User",
    entityId: user.id,
    after: { name: user.name, email: user.email, role: user.role.name },
    ...meta,
  });

  return created(user);
});
