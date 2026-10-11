import prisma from "@/lib/db";
import { ApiError, ok, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { STOCK_MOVEMENT_TYPE } from "@/lib/constants";

/** Receive a purchase: transactionally increments stock and records movements. */
export const POST = withAuth("purchases.receive", async (req, ctx) => {
  const purchase = await prisma.purchase.findUnique({
    where: { id: ctx.params.id },
    include: { items: true },
  });
  if (!purchase) throw new ApiError(404, "Purchase not found");
  if (purchase.status === "RECEIVED") throw new ApiError(409, "Purchase already received");
  if (purchase.status === "CANCELLED") throw new ApiError(409, "Cancelled purchases cannot be received");
  if (purchase.items.length === 0) throw new ApiError(400, "Purchase has no items");

  const result = await prisma.$transaction(async (tx) => {
    for (const item of purchase.items) {
      const existing = await tx.inventoryItem.findUnique({
        where: { variantId_branchId: { variantId: item.variantId, branchId: purchase.branchId } },
      });
      const current = existing?.quantity ?? 0;
      const next = current + item.quantity;

      if (existing) {
        await tx.inventoryItem.update({ where: { id: existing.id }, data: { quantity: next } });
      } else {
        await tx.inventoryItem.create({
          data: { variantId: item.variantId, branchId: purchase.branchId, quantity: next },
        });
      }

      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          branchId: purchase.branchId,
          type: STOCK_MOVEMENT_TYPE.PURCHASE,
          quantity: item.quantity,
          balanceAfter: next,
          referenceType: "Purchase",
          referenceId: purchase.id,
          userId: ctx.user.id,
        },
      });

      // Refresh last-known cost from the purchase.
      await tx.productVariant.update({
        where: { id: item.variantId },
        data: { cost: item.unitCost },
      });
    }

    return tx.purchase.update({
      where: { id: purchase.id },
      data: { status: "RECEIVED", receivedAt: new Date() },
      include: { items: true, supplier: true, branch: true },
    });
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "RECEIVE",
    entity: "Purchase",
    entityId: result.id,
    before: { status: "DRAFT" },
    after: { status: result.status, items: result.items.length },
    ...meta,
  });

  return ok(result);
});
