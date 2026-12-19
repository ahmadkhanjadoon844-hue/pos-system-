import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { exchangeCreateSchema } from "@/lib/validation";
import { generateReference } from "@/lib/sequence";
import { calculateExchange } from "@/lib/exchanges";
import { computeCart } from "@/lib/pos";
import { calculateReturnLineTotal, remainingReturnQuantity } from "@/lib/returns";
import { SALE_STATUS, STOCK_MOVEMENT_TYPE } from "@/lib/constants";

export const POST = withAuth("returns.create", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, exchangeCreateSchema);
  const branchId = resolveBranchId(ctx.user, null, "branches.update");

  const result = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const existing = await tx.return.findUnique({
        where: { clientRequestId: input.clientRequestId },
        include: { items: true, sale: { select: { reference: true } } },
      });
      if (existing) {
        if (existing.userId !== ctx.user.id || (branchId && existing.branchId !== branchId)) {
          throw new ApiError(409, "This exchange request has already been used");
        }
        return {
          record: existing,
          exchangeSale: null,
          customerPays: 0,
          refundableBalance: 0,
          duplicate: true,
        };
      }
    }

    const sale = await tx.sale.findUnique({
      where: { id: input.saleId },
      include: {
        returns: { where: { status: "COMPLETED" }, select: { total: true } },
        items: { include: { returnItems: true, variant: { include: { product: true } } } },
        customer: true,
      },
    });
    if (!sale) throw new ApiError(404, "Original sale not found");
    if (branchId && sale.branchId !== branchId) throw new ApiError(404, "Original sale not found");
    if (sale.status !== SALE_STATUS.COMPLETED && sale.status !== SALE_STATUS.PARTIALLY_REFUNDED) {
      throw new ApiError(409, "Only completed sales can be exchanged");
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
      if (!saleItem) throw new ApiError(400, "One or more original sale items are invalid");
      const returnedQuantity = saleItem.returnItems.reduce((sum, item) => sum + item.quantity, 0);
      const returnedTotal = saleItem.returnItems.reduce((sum, item) => sum + item.lineTotal, 0);
      const returnedTax = saleItem.returnItems.reduce((sum, item) => sum + item.taxAmount, 0);
      const remaining = remainingReturnQuantity(saleItem.quantity, returnedQuantity);
      if (requested.quantity > remaining) {
        throw new ApiError(400, `Exchange quantity for "${saleItem.name}" exceeds ${remaining}`);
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

    const exchangeVariantIds = Array.from(new Set(input.exchangeItems.map((item) => item.variantId)));
    const exchangeVariants = await tx.productVariant.findMany({
      where: {
        id: { in: exchangeVariantIds },
        isActive: true,
        product: { isActive: true },
      },
      include: { product: { include: { taxRate: true } } },
    });
    if (exchangeVariants.length !== exchangeVariantIds.length) {
      throw new ApiError(400, "One or more exchange products are unavailable");
    }
    const exchangeVariantMap = new Map(exchangeVariants.map((variant) => [variant.id, variant]));
    const exchangeCart = computeCart(
      input.exchangeItems.map((item) => {
        const variant = exchangeVariantMap.get(item.variantId)!;
        return {
          unitPrice: variant.price,
          quantity: item.quantity,
          discount: item.discount,
          taxRate: variant.product.taxRate?.rate ?? 0,
        };
      }),
    );

    const returnedValue = refundLines.reduce((sum, line) => sum + line.lineTotal, 0);
    const exchange = calculateExchange({
      returnedValue,
      exchangeValue: exchangeCart.total,
    });

    for (const line of refundLines) {
      if (!line.restock || !line.trackInventory) continue;
      const inventory = await tx.inventoryItem.findUnique({
        where: { variantId_branchId: { variantId: line.variantId, branchId: sale.branchId } },
      });
      const next = (inventory?.quantity ?? 0) + line.quantity;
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
          referenceType: "Exchange",
          referenceId: sale.reference,
          userId: ctx.user.id,
        },
      });
    }

    for (let index = 0; index < input.exchangeItems.length; index += 1) {
      const item = input.exchangeItems[index];
      const variant = exchangeVariantMap.get(item.variantId)!;
      if (!variant.product.trackInventory) continue;
      const inventory = await tx.inventoryItem.findUnique({
        where: { variantId_branchId: { variantId: item.variantId, branchId: sale.branchId } },
      });
      const current = inventory?.quantity ?? 0;
      if (current < item.quantity) {
        throw new ApiError(400, `Insufficient stock for ${variant.product.name} exchange`);
      }
      const next = current - item.quantity;
      await tx.inventoryItem.update({ where: { id: inventory!.id }, data: { quantity: next } });
      await tx.stockMovement.create({
        data: {
          variantId: item.variantId,
          branchId: sale.branchId,
          type: STOCK_MOVEMENT_TYPE.SALE,
          quantity: -item.quantity,
          balanceAfter: next,
          referenceType: "Exchange",
          referenceId: sale.reference,
          userId: ctx.user.id,
        },
      });
    }

    const returnReference = await generateReference("RET", "return");
    const exchangeReference = await generateReference("SALE", "sale");
    const createdReturn = await tx.return.create({
      data: {
        reference: returnReference,
        clientRequestId: input.clientRequestId,
        saleId: sale.id,
        branchId: sale.branchId,
        userId: ctx.user.id,
        reason: input.reason,
        total: returnedValue,
        creditApplied: 0,
        refundMethod: input.paymentMethod,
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
    });

    const exchangeSale = await tx.sale.create({
      data: {
        reference: exchangeReference,
        branchId: sale.branchId,
        userId: ctx.user.id,
        customerId: sale.customerId,
        status: SALE_STATUS.COMPLETED,
        subtotal: exchangeCart.subtotal,
        discountTotal: exchangeCart.discountTotal,
        taxTotal: exchangeCart.taxTotal,
        total: exchangeCart.total,
        paidTotal: exchange.customerPays,
        changeDue: 0,
        fulfillmentStatus: "PENDING",
        notes: `Exchange from ${sale.reference}${input.reason ? ` - ${input.reason}` : ""}`,
        items: {
          create: input.exchangeItems.map((item, index) => {
            const variant = exchangeVariantMap.get(item.variantId)!;
            const line = exchangeCart.lines[index];
            return {
              variantId: item.variantId,
              name: variant.name && variant.name.toLowerCase() !== "default"
                ? `${variant.product.name} (${variant.name})`
                : variant.product.name,
              sku: variant.sku,
              quantity: item.quantity,
              unitPrice: variant.price,
              unitCostAtSale: variant.cost,
              discount: line.discount + line.cartDiscount,
              taxRate: line.taxRate,
              taxAmount: line.tax,
              lineTotal: line.total,
            };
          }),
        },
        payments: exchange.customerPays > 0
          ? {
              create: {
                method: input.paymentMethod,
                amount: exchange.customerPays,
                type: "SALE",
                collectedById: ctx.user.id,
              },
            }
          : undefined,
        orderStatusHistory: {
          create: { toStatus: "PENDING", userId: ctx.user.id },
        },
      },
    });

    const returnedByItem = new Map<string, number>();
    for (const saleItem of sale.items) {
      returnedByItem.set(
        saleItem.id,
        saleItem.returnItems.reduce((sum, item) => sum + item.quantity, 0),
      );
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
      data: { status: fullyReturned ? SALE_STATUS.REFUNDED : SALE_STATUS.PARTIALLY_REFUNDED },
    });
    if (exchange.refundableBalance > 0) {
      await tx.payment.create({
        data: {
          saleId: sale.id,
          method: input.paymentMethod,
          amount: exchange.refundableBalance,
          type: "REFUND_BALANCE",
          collectedById: ctx.user.id,
          receiptReference: `${createdReturn.reference}-X`,
          balanceAfter: 0,
        },
      });
    }

    return {
      record: createdReturn,
      exchangeSale,
      customerPays: exchange.customerPays,
      refundableBalance: exchange.refundableBalance,
      duplicate: false,
    };
  });

  if (!result.duplicate) {
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "REFUND",
      entity: "Exchange",
      entityId: result.record.id,
      after: {
        returnReference: result.record.reference,
        exchangeSaleId: result.exchangeSale?.id,
        exchangeSaleReference: result.exchangeSale?.reference,
        customerPays: result.customerPays,
        refundableBalance: result.refundableBalance,
      },
      ...requestMeta(req),
    });
  }

  return created({
    return: result.record,
    exchangeSale: result.exchangeSale ?? null,
    customerPays: result.customerPays,
    refundableBalance: result.refundableBalance,
  });
});
