import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { supplierCreateSchema } from "@/lib/validation";
import { created, getPagination, ok, paginated, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("suppliers.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const active = sp.get("isActive");
  const where = {
    ...(q
      ? { OR: [{ name: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }] }
      : {}),
    ...(active ? { isActive: active === "true" } : {}),
  };

  if (sp.get("all") === "1") {
    return ok(await prisma.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }));
  }

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.supplier.findMany({ where, orderBy: { name: "asc" }, skip, take }),
    prisma.supplier.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("suppliers.create", async (req, ctx) => {
  const input = await parseJson(req, supplierCreateSchema);
  const supplier = await prisma.supplier.create({ data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Supplier",
    entityId: supplier.id,
    after: supplier,
    ...meta,
  });
  return created(supplier);
});
