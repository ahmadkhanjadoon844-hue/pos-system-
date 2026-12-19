import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { returnCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { SALE_STATUS, STOCK_MOVEMENT_TYPE } from "@/lib/constants";
import { generateReference } from "@/lib/sequence";
import { calculateReturnLineTotal, remainingReturnQuantity } from "@/lib/returns";
import { creditAppliedToReturn, outstandingCreditBalance } from "@/lib/credit";

export const GET = withAuth("returns.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  const q = sp.get("q")?.trim();
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(q ? {
      OR: [
        { reference: { contains: q } },
        { sale: { reference: { contains: q } } },
        { sale: { customer: { name: { contains: q } } } },
      ],
    } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.return.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        sale: { select: { id: true, reference: true, customer: { select: { name: true } } } },
        user: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.return.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("returns.create", async (req, ctx) => {
  const input = await parseJson(req, returnCreateSchema);
  const reference = await generateReference("RET", "return");
  const branchId = resolveBranchId(ctx.user, null, "branches.update");
  const result = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const existing = await tx.return.findUnique({
        where: { clientRequestId: input.clientRequestId },
        include: { items: true, sale: { select: { reference: true } } },
      });
      if (existing) {
        if (existing.userId !== ctx.user.id || (branchId && existing.branchId !== branchId)) {
          throw new ApiError(409, "This return request has already been used");
        }
        const sameItems =
          existing.items.length === input.items.length &&
          input.items.every((requested) =>
            existing.items.some(
              (item) =>
                item.saleItemId === requested.saleItemId &&
                item.quantity === requested.quantity &&
                item.restock === requested.restock,
            ),
          );
        if (
          existing.saleId !== input.saleId ||
          existing.refundMethod !== input.refundMethod ||
          existing.reason !== input.reason ||
          !sameItems
        ) {
          throw new ApiError(409, "This return request key was already used for different details");
        }
        return { record: existing, duplicate: true };
      }
    }

    const sale = await tx.sale.findUnique({
      where: { id: input.saleId },
      include: {
        returns: { where: { status: "COMPLETED" }, select: { total: true } },
        items: { include: { returnItems: true, variant: { include: { product: true } } } },
      },
    });
    if (!sale) throw new ApiError(404, "Sale not found");
    if (branchId && sale.branchId !== branchId) throw new ApiError(404, "Sale not found");
    if (sale.status !== SALE_STATUS.COMPLETED && sale.status !== SALE_STATUS.PARTIALLY_REFUNDED) {
      throw new ApiError(409, "Only completed sales can be returned");
    }

    const refundLines: {
      saleItemId: string;
      variantId: string;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      taxAmount: number;
      restock: boolean;
      trackInventory: boolean;
    }[] = [];

    for (const requested of input.items) {
      const saleItem = sale.items.find((item) => item.id === requested.saleItemId);
      if (!saleItem) throw new ApiError(400, "One or more sale items are invalid");

      const returnedQuantity = saleItem.returnItems.reduce((sum, item) => sum + item.quantity, 0);
      const returnedTotal = saleItem.returnItems.reduce((sum, item) => sum + item.lineTotal, 0);
      const returnedTax = saleItem.returnItems.reduce((sum, item) => sum + item.taxAmount, 0);
      const remaining = remainingReturnQuantity(saleItem.quantity, returnedQuantity);
      const quantityTolerance = Number.EPSILON * Math.max(1, Math.abs(saleItem.quantity)) * 4;
      if (requested.quantity > remaining + quantityTolerance) {
        throw new ApiError(
          400,
          `Return quantity for "${saleItem.name}" exceeds the remaining returnable quantity (${remaining})`,
        );
      }
      const lineTotal = calculateReturnLineTotal({
        originalTotal: saleItem.lineTotal,
        originalQuantity: saleItem.quantity,
        returnedTotal,
        returnedQuantity,
        quantity: requested.quantity,
      });
      const taxAmount = calculateReturnLineTotal({
        originalTotal: saleItem.taxAmount,
        originalQuantity: saleItem.quantity,
        returnedTotal: returnedTax,
        returnedQuantity,
        quantity: requested.quantity,
      });

      refundLines.push({
        saleItemId: saleItem.id,
        variantId: saleItem.variantId,
        quantity: requested.quantity,
        unitPrice: Math.round(lineTotal / requested.quantity),
        lineTotal,
        taxAmount,
        restock: requested.restock,
        trackInventory: saleItem.variant.product.trackInventory,
      });
    }

    const total = refundLines.reduce((sum, line) => sum + line.lineTotal, 0);
    if (total <= 0) throw new ApiError(400, "Refund total must be greater than zero");
    const previousReturns = sale.returns.reduce((sum, item) => sum + item.total, 0);
    const outstandingBeforeReturn = sale.creditDueAt
      ? outstandingCreditBalance(sale.total, sale.paidTotal, previousReturns)
      : 0;
    const creditApplied = creditAppliedToReturn(total, outstandingBeforeReturn);

    for (const line of refundLines) {
      if (!line.restock || !line.trackInventory) continue;
      const inventory = await tx.inventoryItem.findUnique({
        where: { variantId_branchId: { variantId: line.variantId, branchId: sale.branchId } },
      });
      const current = inventory?.quantity ?? 0;
      const next = current + line.quantity;

      if (inventory) {
        await tx.inventoryItem.update({ where: { id: inventory.id }, data: { quantity: next } });
      } else {
        await tx.inventoryItem.create({
          data: { variantId: line.variantId, branchId: sale.branchId, quantity: next },
        });
      }

      await tx.stockMovement.create({
        data: {
          variantId: line.variantId,
          branchId: sale.branchId,
          type: STOCK_MOVEMENT_TYPE.RETURN,
          quantity: line.quantity,
          balanceAfter: next,
          referenceType: "Return",
          referenceId: reference,
          userId: ctx.user.id,
        },
      });
    }

    const createdReturn = await tx.return.create({
      data: {
        reference,
        clientRequestId: input.clientRequestId,
        saleId: sale.id,
        branchId: sale.branchId,
        userId: ctx.user.id,
        reason: input.reason,
        total,
        creditApplied,
        refundMethod: input.refundMethod,
        status: "COMPLETED",
        items: {
          create: refundLines.map((line) => ({
            saleItemId: line.saleItemId,
            variantId: line.variantId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
            taxAmount: line.taxAmount,
            restock: line.restock,
          })),
        },
      },
      include: { items: true, sale: { select: { reference: true } } },
    });

    // Update sale status based on whether everything has now been returned.
    const returnedByItem = new Map<string, number>();
    for (const saleItem of sale.items) {
      const previous = saleItem.returnItems.reduce((sum, r) => sum + r.quantity, 0);
      returnedByItem.set(saleItem.id, previous);
    }
    for (const line of refundLines) {
      returnedByItem.set(line.saleItemId, (returnedByItem.get(line.saleItemId) ?? 0) + line.quantity);
    }
    const fullyReturned = sale.items.every(
      (saleItem) =>
        (returnedByItem.get(saleItem.id) ?? 0) >=
        saleItem.quantity - Number.EPSILON * Math.max(1, Math.abs(saleItem.quantity)) * 4,
    );
    await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: fullyReturned ? SALE_STATUS.REFUNDED : SALE_STATUS.PARTIALLY_REFUNDED,
      },
    });
    const refundAmount = total - creditApplied;
    if (refundAmount > 0) {
      await tx.payment.create({
        data: {
          saleId: sale.id,
          method: input.refundMethod,
          amount: refundAmount,
          type: "REFUND",
          collectedById: ctx.user.id,
          receiptReference: `${reference}-RF`,
        },
      });
    }

    return { record: createdReturn, duplicate: false };
  });

  if (result.duplicate) return ok(result.record);
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "REFUND",
    entity: "Return",
    entityId: result.record.id,
    after: {
      reference: result.record.reference,
      total: result.record.total,
      creditApplied: result.record.creditApplied,
      saleId: input.saleId,
    },
    ...meta,
  });

  return created(result.record);
});
