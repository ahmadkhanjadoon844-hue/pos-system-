import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { categoryCreateSchema } from "@/lib/validation";
import {
  created,
  getPagination,
  ok,
  paginated,
  parseJson,
  requestMeta,
  withAuth,
} from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("categories.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const active = sp.get("isActive");
  const where = {
    ...(q ? { name: { contains: q } } : {}),
    ...(active ? { isActive: active === "true" } : {}),
  };

  if (sp.get("all") === "1") {
    return ok(await prisma.category.findMany({ where, orderBy: { name: "asc" } }));
  }

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.category.findMany({
      where,
      orderBy: { name: "asc" },
      skip,
      take,
      include: { _count: { select: { products: true } } },
    }),
    prisma.category.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("categories.create", async (req, ctx) => {
  const input = await parseJson(req, categoryCreateSchema);
  const category = await prisma.category.create({ data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Category",
    entityId: category.id,
    after: category,
    ...meta,
  });
  return created(category);
});
