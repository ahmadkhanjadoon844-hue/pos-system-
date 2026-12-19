import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, getPagination, ok, paginated, parseJson, resolveBranchId, withAuth } from "@/lib/api";
import { z } from "zod";
import { STOCK_MOVEMENT_TYPE } from "@/lib/constants";

const batchSchema = z.object({
  branchId: z.string().optional().nullable(),
  variantId: z.string().min(1),
  batchNo: z.string().trim().min(1).max(100),
  quantity: z.number().nonnegative(),
  expiryDate: z.string().datetime({ offset: true }).optional().nullable(),
});

export const GET = withAuth("inventory.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const where = {
    ...(branchId ? { branchId } : {}),
    ...(sp.get("variantId") ? { variantId: sp.get("variantId")! } : {}),
    ...(sp.get("expiring") === "1"
      ? { expiryDate: { gte: new Date(), lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } }
      : {}),
  };
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.inventoryBatch.findMany({ where, orderBy: [{ expiryDate: "asc" }, { batchNo: "asc" }], skip, take }),
    prisma.inventoryBatch.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("inventory.adjust", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, batchSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");
  const variant = await prisma.productVariant.findUnique({ where: { id: input.variantId } });
  if (!variant) throw new ApiError(404, "Product variant not found");
  const batch = await prisma.$transaction(async (tx) => {
    const unique = {
      branchId_variantId_batchNo: {
        branchId,
        variantId: input.variantId,
        batchNo: input.batchNo,
      },
    };
    const existingBatch = await tx.inventoryBatch.findUnique({ where: unique });
    const delta = input.quantity - (existingBatch?.quantity ?? 0);
    const inventory = await tx.inventoryItem.findUnique({
      where: { variantId_branchId: { variantId: input.variantId, branchId } },
    });

    let balanceAfter = inventory?.quantity ?? 0;
    if (delta < 0) {
      if (!inventory) throw new ApiError(400, "Batch quantity exceeds on-hand inventory");
      const updated = await tx.inventoryItem.updateMany({
        where: { id: inventory.id, quantity: { gte: -delta } },
        data: { quantity: { decrement: -delta } },
      });
      if (updated.count !== 1) throw new ApiError(409, "Batch quantity exceeds on-hand inventory");
      balanceAfter = (await tx.inventoryItem.findUniqueOrThrow({ where: { id: inventory.id } })).quantity;
    } else if (delta > 0) {
      const updatedInventory = await tx.inventoryItem.upsert({
        where: { variantId_branchId: { variantId: input.variantId, branchId } },
        create: { variantId: input.variantId, branchId, quantity: delta },
        update: { quantity: { increment: delta } },
      });
      balanceAfter = updatedInventory.quantity;
    }

    const expiryDate = input.expiryDate === undefined
      ? existingBatch?.expiryDate ?? null
      : input.expiryDate ? new Date(input.expiryDate) : null;
    let savedBatch;
    if (existingBatch) {
      const updated = await tx.inventoryBatch.updateMany({
        where: { id: existingBatch.id, quantity: existingBatch.quantity },
        data: { quantity: input.quantity, expiryDate },
      });
      if (updated.count !== 1) {
        throw new ApiError(409, "Batch changed while the adjustment was being processed");
      }
      savedBatch = await tx.inventoryBatch.findUniqueOrThrow({ where: { id: existingBatch.id } });
    } else {
      savedBatch = await tx.inventoryBatch.create({
        data: {
          branchId,
          variantId: input.variantId,
          batchNo: input.batchNo,
          quantity: input.quantity,
          expiryDate,
        },
      });
    }
    if (delta !== 0) {
      await tx.stockMovement.create({
        data: {
          variantId: input.variantId,
          branchId,
          type: STOCK_MOVEMENT_TYPE.ADJUSTMENT,
          quantity: delta,
          balanceAfter,
          referenceType: "InventoryBatch",
          referenceId: savedBatch.id,
          note: `Batch ${input.batchNo} quantity updated`,
          userId: ctx.user.id,
        },
      });
    }
    return savedBatch;
  });
  return created(batch);
});
