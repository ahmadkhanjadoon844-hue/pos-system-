import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { STOCK_MOVEMENT_TYPE } from "@/lib/constants";
import { generateReference } from "@/lib/sequence";
import { z } from "zod";
import { reserveTransferStock } from "@/lib/phase3";

const transferSchema = z.object({
  clientRequestId: z.string().uuid().optional(),
  fromBranchId: z.string().min(1),
  toBranchId: z.string().min(1),
  note: z.string().trim().max(500).optional().nullable(),
  items: z.array(z.object({
    variantId: z.string().min(1),
    quantity: z.number().positive(),
  })).min(1),
}).refine((input) => input.fromBranchId !== input.toBranchId, "Source and destination branches must differ");

export const GET = withAuth("inventory.view", async (req: NextRequest, ctx) => {
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const sp = req.nextUrl.searchParams;
  const where = branchId
    ? { OR: [{ fromBranchId: branchId }, { toBranchId: branchId }] }
    : {};
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.stockTransfer.findMany({
      where,
      include: {
        fromBranch: { select: { id: true, name: true } },
        toBranch: { select: { id: true, name: true } },
        items: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.stockTransfer.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("inventory.adjust", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, transferSchema);
  const fromBranchId = resolveBranchId(ctx.user, input.fromBranchId, "branches.update");
  if (!fromBranchId || fromBranchId !== input.fromBranchId) {
    throw new ApiError(403, "Source branch is outside your allowed scope");
  }
  if (!ctx.user.permissions.includes("branches.update")) {
    throw new ApiError(403, "Only authorized branch managers can transfer stock");
  }

  const result = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const duplicate = await tx.stockTransfer.findUnique({
        where: { clientRequestId: input.clientRequestId },
        include: { items: true, fromBranch: true, toBranch: true },
      });
      if (duplicate) {
        if (
          duplicate.fromBranchId !== input.fromBranchId ||
          duplicate.toBranchId !== input.toBranchId ||
          duplicate.userId !== ctx.user.id
        ) throw new ApiError(409, "This transfer request has already been used");
        return { transfer: duplicate, duplicate: true };
      }
    }

    const source = await tx.branch.findUnique({ where: { id: input.fromBranchId } });
    const destination = await tx.branch.findUnique({ where: { id: input.toBranchId } });
    if (!source?.isActive || !destination?.isActive) throw new ApiError(400, "Both branches must be active");

    const reference = await generateReference("TRF", "transfer");
    const transfer = await tx.stockTransfer.create({
      data: {
        reference,
        clientRequestId: input.clientRequestId,
        fromBranchId: input.fromBranchId,
        toBranchId: input.toBranchId,
        note: input.note,
        userId: ctx.user.id,
      },
    });

    for (const item of input.items) {
      const sourceInventory = await tx.inventoryItem.findUnique({
        where: { variantId_branchId: { variantId: item.variantId, branchId: input.fromBranchId } },
      });
      if (!sourceInventory) throw new ApiError(400, "Insufficient stock at the source branch");
      const sourceNext = await reserveTransferStock(
        sourceInventory.quantity,
        item.quantity,
        async (quantity) => {
          const updated = await tx.inventoryItem.updateMany({
            where: { id: sourceInventory.id, quantity: { gte: quantity } },
            data: { quantity: { decrement: quantity } },
          });
          if (updated.count !== 1) return null;
          const current = await tx.inventoryItem.findUnique({ where: { id: sourceInventory.id } });
          return current?.quantity ?? null;
        },
      );
      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          branchId: input.fromBranchId,
          type: STOCK_MOVEMENT_TYPE.TRANSFER_OUT,
          quantity: -item.quantity,
          balanceAfter: sourceNext,
          referenceType: "StockTransfer",
          referenceId: transfer.id,
          note: input.note,
          userId: ctx.user.id,
        },
      });

      const destinationInventory = await tx.inventoryItem.upsert({
        where: { variantId_branchId: { variantId: item.variantId, branchId: input.toBranchId } },
        create: { variantId: item.variantId, branchId: input.toBranchId, quantity: item.quantity },
        update: { quantity: { increment: item.quantity } },
      });
      const destinationNext = destinationInventory.quantity;
      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          branchId: input.toBranchId,
          type: STOCK_MOVEMENT_TYPE.TRANSFER_IN,
          quantity: item.quantity,
          balanceAfter: destinationNext,
          referenceType: "StockTransfer",
          referenceId: transfer.id,
          note: input.note,
          userId: ctx.user.id,
        },
      });
      await tx.stockTransferItem.create({
        data: { transferId: transfer.id, variantId: item.variantId, quantity: item.quantity },
      });
    }

    return {
      transfer: await tx.stockTransfer.findUnique({
        where: { id: transfer.id },
        include: { items: true, fromBranch: true, toBranch: true },
      }),
      duplicate: false,
    };
  });

  if (!result.duplicate) {
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "TRANSFER",
      entity: "StockTransfer",
      entityId: result.transfer?.id,
      after: { reference: result.transfer?.reference, from: input.fromBranchId, to: input.toBranchId },
      ...requestMeta(req),
    });
  }

  return created(result.transfer);
});
