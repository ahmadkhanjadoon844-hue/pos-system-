import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { returnCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { SALE_STATUS, STOCK_MOVEMENT_TYPE } from "@/lib/constants";
import { generateReference } from "@/lib/sequence";

export const GET = withAuth("returns.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const where = {
    ...(branchId ? { branchId } : {}),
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

  const sale = await prisma.sale.findUnique({
    where: { id: input.saleId },
    include: {
      items: { include: { returnItems: true, variant: { include: { product: true } } } },
    },
  });
  if (!sale) throw new ApiError(404, "Sale not found");
  if (sale.status === SALE_STATUS.VOID) throw new ApiError(409, "Cannot return a voided sale");

  // Validate quantities against previously returned amounts.
  const refundLines: {
    saleItemId: string;
    variantId: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    restock: boolean;
    trackInventory: boolean;
  }[] = [];

  for (const requested of input.items) {
    const saleItem = sale.items.find((item) => item.id === requested.saleItemId);
    if (!saleItem) throw new ApiError(400, "One or more sale items are invalid");

    const alreadyReturned = saleItem.returnItems.reduce((sum, r) => sum + r.quantity, 0);
    const remaining = saleItem.quantity - alreadyReturned;
    if (requested.quantity > remaining) {
      throw new ApiError(
        400,
        `Return quantity for "${saleItem.name}" exceeds the remaining returnable quantity (${remaining})`,
      );
    }

    const effectiveUnit = Math.round(saleItem.lineTotal / saleItem.quantity);
    const lineTotal = Math.round(effectiveUnit * requested.quantity);

    refundLines.push({
      saleItemId: saleItem.id,
      variantId: saleItem.variantId,
      quantity: requested.quantity,
      unitPrice: effectiveUnit,
      lineTotal,
      restock: requested.restock,
      trackInventory: saleItem.variant.product.trackInventory,
    });
  }

  const total = refundLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const reference = await generateReference("RET", "return");

  const result = await prisma.$transaction(async (tx) => {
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
        saleId: sale.id,
        branchId: sale.branchId,
        userId: ctx.user.id,
        reason: input.reason,
        total,
        refundMethod: input.refundMethod,
        status: "COMPLETED",
        items: {
          create: refundLines.map((line) => ({
            saleItemId: line.saleItemId,
            variantId: line.variantId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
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
      (saleItem) => (returnedByItem.get(saleItem.id) ?? 0) >= saleItem.quantity,
    );
    await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: fullyReturned ? SALE_STATUS.REFUNDED : SALE_STATUS.PARTIALLY_REFUNDED,
      },
    });

    return createdReturn;
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "REFUND",
    entity: "Return",
    entityId: result.id,
    after: { reference: result.reference, total: result.total, saleId: sale.id },
    ...meta,
  });

  return created(result);
});
