import prisma from "@/lib/db";
import { inventoryAdjustSchema } from "@/lib/validation";
import { ApiError, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { STOCK_MOVEMENT_TYPE } from "@/lib/constants";
import { calculateStockIssue } from "@/lib/phase3";

/** Manual stock adjustment. Always records a StockMovement inside a transaction. */
export const POST = withAuth("inventory.adjust", async (req, ctx) => {
  const input = await parseJson(req, inventoryAdjustSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required to adjust stock");

  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    include: { product: { select: { name: true } } },
  });
  if (!variant) throw new ApiError(404, "Product variant not found");

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.inventoryItem.findUnique({
      where: { variantId_branchId: { variantId: input.variantId, branchId } },
    });
    const current = existing?.quantity ?? 0;
    const next = current + input.delta;

    if (next < 0) throw new ApiError(400, "Adjustment would result in negative stock");

    const inventory = existing
      ? await tx.inventoryItem.update({
          where: { id: existing.id },
          data: { quantity: next },
        })
      : await tx.inventoryItem.create({
          data: { variantId: input.variantId, branchId, quantity: next },
        });

    const movement = await tx.stockMovement.create({
      data: {
        variantId: input.variantId,
        branchId,
        type: input.reason === "DAMAGE"
          ? "DAMAGED"
          : input.reason === "EXPIRED"
            ? "EXPIRED"
            : input.reason === "LOST"
              ? "LOST"
              : STOCK_MOVEMENT_TYPE.ADJUSTMENT,
        quantity: input.delta,
        balanceAfter: next,
        referenceType: "Manual",
        note: input.note ?? null,
        userId: ctx.user.id,
      },
    });

    return { inventory, movement, previous: current };
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "ADJUST",
    entity: "InventoryItem",
    entityId: result.inventory.id,
    before: { quantity: result.previous },
    after: { quantity: result.inventory.quantity, delta: input.delta, variant: variant.product.name },
    ...meta,
  });

  return ok(result.inventory);
});
