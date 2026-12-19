import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, ok, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("inventory.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const variantId = sp.get("variantId");
  if (!variantId) throw new ApiError(400, "Variant is required");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: {
      product: { select: { name: true } },
      inventory: branchId ? { where: { branchId } } : true,
    },
  });
  if (!variant) throw new ApiError(404, "Product variant not found");
  return ok({
    productName: variant.product.name,
    variantName: variant.name,
    sku: variant.sku,
    barcode: variant.barcode,
    price: variant.price,
    quantity: variant.inventory.reduce((sum, row) => sum + row.quantity, 0),
  });
});
