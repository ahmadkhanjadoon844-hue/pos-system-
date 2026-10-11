import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { getPagination, ok, paginated, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("inventory.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const lowStock = sp.get("lowStock") === "1";

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(q
      ? {
          OR: [
            { variant: { sku: { contains: q } } },
            { variant: { barcode: { contains: q } } },
            { variant: { product: { name: { contains: q } } } },
          ],
        }
      : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [rows, total] = await Promise.all([
    prisma.inventoryItem.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip,
      take,
      include: {
        branch: { select: { id: true, name: true } },
        variant: {
          include: {
            product: {
              select: { id: true, name: true, sku: true, unit: true, lowStockAlert: true },
            },
          },
        },
      },
    }),
    prisma.inventoryItem.count({ where }),
  ]);

  const data = lowStock
    ? rows.filter((row) => row.reorderLevel > 0 && row.quantity <= row.reorderLevel)
    : rows;

  return ok(paginated(data, lowStock ? data.length : total, page, pageSize));
});
