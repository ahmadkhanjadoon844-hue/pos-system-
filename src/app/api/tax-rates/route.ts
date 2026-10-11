import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { taxRateCreateSchema } from "@/lib/validation";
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

export const GET = withAuth("products.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  if (sp.get("all") === "1") {
    return ok(
      await prisma.taxRate.findMany({
        where: { isActive: true },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      }),
    );
  }
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.taxRate.findMany({ orderBy: { name: "asc" }, skip, take }),
    prisma.taxRate.count(),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("products.create", async (req, ctx) => {
  const input = await parseJson(req, taxRateCreateSchema);
  const taxRate = await prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.taxRate.updateMany({ data: { isDefault: false } });
    }
    return tx.taxRate.create({ data: input });
  });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "TaxRate",
    entityId: taxRate.id,
    after: taxRate,
    ...meta,
  });
  return created(taxRate);
});
