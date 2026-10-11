import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { customerCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("customers.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const where = {
    ...(q
      ? {
          OR: [
            { name: { contains: q } },
            { email: { contains: q } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };

  if (sp.get("all") === "1") {
    return ok(await prisma.customer.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }));
  }

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: { _count: { select: { sales: true } } },
    }),
    prisma.customer.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("customers.create", async (req, ctx) => {
  const input = await parseJson(req, customerCreateSchema);
  if (!input.name) throw new ApiError(400, "Name is required");
  const customer = await prisma.customer.create({ data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Customer",
    entityId: customer.id,
    after: customer,
    ...meta,
  });
  return created(customer);
});
