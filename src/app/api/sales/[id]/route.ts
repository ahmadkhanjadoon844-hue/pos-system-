import prisma from "@/lib/db";
import { saleCompleteSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { computeChange, sumPayments } from "@/lib/pos";
import { SALE_STATUS, STOCK_MOVEMENT_TYPE } from "@/lib/constants";

export const GET = withAuth("sales.view", async (_req, ctx) => {
  try {
    const sale = await prisma.sale.findUnique({
      where: { id: ctx.params.id },
      include: {
        customer: true,
        branch: true,
        user: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            variant: { select: { id: true, sku: true, product: { select: { id: true, name: true } } } },
            returnItems: { select: { quantity: true } },
          },
        },
        payments: true,
        returns: { include: { items: true }, orderBy: { createdAt: "desc" } },
      },
    });
    if (!sale) throw new ApiError(404, "Sale not found");
    return ok(sale);
  } catch (error) {
    return handleError(error);
  }
});

/** Complete a held sale: validates payment, deducts stock and records movements. */
export const PATCH = withAuth("sales.create", async (req, ctx) => {
  const input = await parseJson(req, saleCompleteSchema);
  const sale = await prisma.sale.findUnique({
    where: { id: ctx.params.id },
    include: { items: true },
  });
  if (!sale) throw new ApiError(404, "Sale not found");
  if (sale.status !== SALE_STATUS.HELD) {
    throw new ApiError(409, "Only held sales can be completed");
  }

  const paidTotal = sumPayments(input.payments);
  if (paidTotal < sale.total) throw new ApiError(400, "Payment does not cover the total amount");
  const changeDue = computeChange(paidTotal, sale.total);

  const variantIds = Array.from(new Set(sale.items.map((item) => item.variantId)));
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    include: { product: { select: { trackInventory: true, name: true } } },
  });
  const trackById = new Map(variants.map((v) => [v.id, v.product.trackInventory]));

  const updated = await prisma.$transaction(async (tx) => {
    for (const item of sale.items) {
      if (!trackById.get(item.variantId)) continue;
      const inventory = await tx.inventoryItem.findUnique({
        where: { variantId_branchId: { variantId: item.variantId, branchId: sale.branchId } },
      });
      const current = inventory?.quantity ?? 0;
      if (current < item.quantity) throw new ApiError(400, `Insufficient stock for ${item.name}`);
      const next = current - item.quantity;
      if (inventory) {
        await tx.inventoryItem.update({ where: { id: inventory.id }, data: { quantity: next } });
      } else {
        await tx.inventoryItem.create({
          data: { variantId: item.variantId, branchId: sale.branchId, quantity: next },
        });
      }
      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          branchId: sale.branchId,
          type: STOCK_MOVEMENT_TYPE.SALE,
          quantity: -item.quantity,
          balanceAfter: next,
          referenceType: "Sale",
          referenceId: sale.reference,
          userId: ctx.user.id,
        },
      });
    }

    return tx.sale.update({
      where: { id: sale.id },
      data: {
        status: SALE_STATUS.COMPLETED,
        paidTotal,
        changeDue,
        notes: input.notes ?? sale.notes,
        payments: {
          create: input.payments.map((payment) => ({
            method: payment.method,
            amount: payment.amount,
            reference: payment.reference,
          })),
        },
      },
      include: { items: true, payments: true, customer: true },
    });
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "SALE",
    entity: "Sale",
    entityId: updated.id,
    before: { status: sale.status },
    after: { status: updated.status, total: updated.total },
    ...meta,
  });

  return ok(updated);
});
