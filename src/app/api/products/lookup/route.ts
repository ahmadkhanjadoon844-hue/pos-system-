import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { resolveBranchId } from "@/lib/api";
import { createOfflinePriceToken } from "@/lib/offline-pricing";
import { normalizeBarcode } from "@/lib/barcode";

function addOfflinePriceTokens<T extends {
  id: string;
  price: number;
  cost: number;
  product: { taxRate: { rate: number } | null };
}>(variants: T[], branchId: string | null, userId: string) {
  return variants.map((variant) => ({
    ...variant,
    offlinePriceToken: branchId
      ? createOfflinePriceToken({
          variantId: variant.id,
          branchId,
          userId,
          unitPrice: variant.price,
          unitCost: variant.cost,
          taxRate: variant.product.taxRate?.rate ?? 0,
        })
      : null,
  }));
}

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
  const all = sp.get("all") === "1";
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const baseInclude = {
    product: {
      select: {
        id: true,
        name: true,
        unit: true,
        sku: true,
        barcode: true,
        imageUrl: true,
        isActive: true,
        taxRate: { select: { rate: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    },
    inventory: branchId ? { where: { branchId } } : true,
  } as const;

  if (barcode) {
    const normalizedBarcode = normalizeBarcode(barcode);
    const variant = await prisma.productVariant.findFirst({
      where: {
        isActive: true,
        OR: [
          { barcode: normalizedBarcode },
          { sku: normalizedBarcode },
          { product: { barcode: normalizedBarcode, isActive: true } },
          { product: { sku: normalizedBarcode, isActive: true } },
        ],
        product: { isActive: true },
      },
      include: baseInclude,
    });
    if (!variant) return ok({ data: [] });
    return ok({ data: addOfflinePriceTokens([variant], branchId, ctx.user.id) });
  }

  const take = all ? 5000 : 60;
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
    take,
    orderBy: { product: { name: "asc" } },
  });

  const data = addOfflinePriceTokens(variants, branchId, ctx.user.id);
  return ok(all ? { data, truncated: variants.length === take } : { data });
});
