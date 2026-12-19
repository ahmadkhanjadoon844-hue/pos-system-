import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { SALE_STATUS } from "@/lib/constants";
import { remainingReturnQuantity } from "@/lib/returns";

export const GET = withAuth("returns.create", async (req: NextRequest, ctx) => {
  const query = req.nextUrl.searchParams.get("q")?.trim();
  if (!query) return ok({ data: [] });

  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const sales = await prisma.sale.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
      status: { in: [SALE_STATUS.COMPLETED, SALE_STATUS.PARTIALLY_REFUNDED] },
      OR: [
        { reference: { contains: query } },
        {
          items: {
            some: {
              OR: [
                { sku: { equals: query } },
                { variant: { barcode: { equals: query } } },
                { variant: { product: { barcode: { equals: query } } } },
              ],
            },
          },
        },
      ],
    },
    take: 25,
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { name: true } },
      branch: { select: { name: true } },
      items: {
        include: {
          returnItems: { select: { quantity: true, lineTotal: true, taxAmount: true } },
          variant: {
            select: {
              barcode: true,
              product: { select: { barcode: true, trackInventory: true } },
            },
          },
        },
      },
    },
  });

  const data = sales.map((sale) => ({
    id: sale.id,
    reference: sale.reference,
    status: sale.status,
    total: sale.total,
    createdAt: sale.createdAt,
    customer: sale.customer,
    branch: sale.branch,
    items: sale.items
      .map((item) => {
        const returnedQuantity = item.returnItems.reduce((sum, returned) => sum + returned.quantity, 0);
        const returnedTotal = item.returnItems.reduce((sum, returned) => sum + returned.lineTotal, 0);
        const returnedTax = item.returnItems.reduce((sum, returned) => sum + returned.taxAmount, 0);
        const remainingQuantity = remainingReturnQuantity(item.quantity, returnedQuantity);
        return {
          id: item.id,
          name: item.name,
          sku: item.sku,
          barcode: item.variant.barcode ?? item.variant.product.barcode,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          returnedQuantity,
          returnedTotal,
          returnedTax,
          remainingQuantity,
          trackInventory: item.variant.product.trackInventory,
        };
      })
      .filter((item) => item.remainingQuantity > 0),
  })).filter((sale) => sale.items.length > 0);

  return ok({ data });
});
