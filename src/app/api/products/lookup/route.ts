import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { resolveBranchId } from "@/lib/api";

/**
 * POS product lookup. Supports:
 *  - ?barcode=CODE  -> exact variant match (falls back to product barcode)
 *  - ?q=TEXT        -> fuzzy search across name / sku / barcode
 * Returns sellable variants with price, tax rate and current branch stock.
 */
export const GET = withAuth(["pos.access", "products.view"], async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const barcode = sp.get("barcode")?.trim();
  const q = sp.get("q")?.trim();
  const categoryId = sp.get("categoryId")?.trim();
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const baseInclude = {
    product: {
      select: {
        id: true,
        name: true,
        unit: true,
        isActive: true,
        taxRate: { select: { rate: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    },
    inventory: branchId ? { where: { branchId } } : true,
  } as const;

  if (barcode) {
    const variant = await prisma.productVariant.findFirst({
      where: {
        isActive: true,
        OR: [{ barcode }, { product: { barcode, isActive: true } }],
        product: { isActive: true },
      },
      include: baseInclude,
    });
    if (!variant) return ok({ data: [] });
    return ok({ data: [variant] });
  }

  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true,
      product: { isActive: true, ...(categoryId ? { categoryId } : {}) },
      ...(q
        ? {
            OR: [
              { name: { contains: q } },
              { sku: { contains: q } },
              { barcode: { contains: q } },
              { product: { name: { contains: q } } },
              { product: { sku: { contains: q } } },
            ],
          }
        : {}),
    },
    include: baseInclude,
    take: 60,
    orderBy: { product: { name: "asc" } },
  });

  return ok({ data: variants });
});
