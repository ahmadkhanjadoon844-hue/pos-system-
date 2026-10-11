import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { getPagination, ok, paginated, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("inventory.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const variantId = sp.get("variantId");
  const type = sp.get("type");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const where = {
    ...(variantId ? { variantId } : {}),
    ...(type ? { type } : {}),
    ...(branchId ? { branchId } : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        variant: {
          select: {
            id: true,
            sku: true,
            name: true,
            product: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.stockMovement.count({ where }),
  ]);

  return ok(paginated(data, total, page, pageSize));
});
