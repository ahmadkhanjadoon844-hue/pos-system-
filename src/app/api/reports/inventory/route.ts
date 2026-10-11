import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};

  const variants = await prisma.productVariant.findMany({
    where: { isActive: true, product: { isActive: true } },
    include: {
      product: { select: { id: true, name: true, unit: true, category: { select: { name: true } } } },
      inventory: { where: scope, include: { branch: { select: { id: true, name: true } } } },
    },
  });

  const items = variants
    .map((variant) => {
      const quantity = variant.inventory.reduce((sum, row) => sum + row.quantity, 0);
      const reorderLevel = variant.inventory.reduce(
        (max, row) => Math.max(max, row.reorderLevel),
        0,
      );
      return {
        variantId: variant.id,
        productName: variant.product.name,
        variantName: variant.name,
        sku: variant.sku,
        unit: variant.product.unit,
        category: variant.product.category?.name ?? "Uncategorized",
        quantity,
        reorderLevel,
        cost: variant.cost,
        price: variant.price,
        costValue: Math.round(quantity * variant.cost),
        retailValue: Math.round(quantity * variant.price),
        low: reorderLevel > 0 && quantity <= reorderLevel,
      };
    })
    .sort((a, b) => b.retailValue - a.retailValue);

  const totals = items.reduce(
    (acc, item) => {
      acc.units += item.quantity;
      acc.costValue += item.costValue;
      acc.retailValue += item.retailValue;
      if (item.low) acc.lowStockCount += 1;
      return acc;
    },
    { units: 0, costValue: 0, retailValue: 0, lowStockCount: 0 },
  );

  return ok({
    items,
    lowStock: items.filter((item) => item.low),
    totals,
  });
});
