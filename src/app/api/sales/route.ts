import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { saleCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { computeCart, computeChange, sumPayments } from "@/lib/pos";
import { SALE_STATUS, STOCK_MOVEMENT_TYPE } from "@/lib/constants";
import { generateReference } from "@/lib/sequence";
import { isValidOfflineSaleTimestamp, verifyOfflinePriceToken } from "@/lib/offline-pricing";

interface CheckoutVariant {
  id: string;
  name: string;
  sku: string;
  price: number;
  cost: number;
  productId: string;
  productName: string;
  trackInventory: boolean;
  taxRate: number;
}

async function loadVariants(variantIds: string[], includeInactive = false): Promise<Map<string, CheckoutVariant>> {
  const variants = await prisma.productVariant.findMany({
    where: {
      id: { in: variantIds },
      ...(includeInactive ? {} : { isActive: true }),
      product: includeInactive ? {} : { isActive: true },
    },
    include: { product: { include: { taxRate: true } } },
  });
  const map = new Map<string, CheckoutVariant>();
  for (const variant of variants) {
    map.set(variant.id, {
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      price: variant.price,
      cost: variant.cost,
      productId: variant.productId,
      productName: variant.product.name,
      trackInventory: variant.product.trackInventory,
      taxRate: variant.product.taxRate?.rate ?? 0,
    });
  }
  return map;
}

function displayName(variant: CheckoutVariant): string {
  return variant.name && variant.name.toLowerCase() !== "default"
    ? `${variant.productName} (${variant.name})`
    : variant.productName;
}

export const GET = withAuth("sales.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const status = sp.get("status");
  const customerId = sp.get("customerId");
  const from = sp.get("from");
  const to = sp.get("to");
  const userId = sp.get("userId");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(status ? { status } : {}),
    ...(customerId ? { customerId } : {}),
    ...(userId ? { userId } : {}),
    ...(q ? { OR: [{ reference: { contains: q } }, { customer: { name: { contains: q } } }] } : {}),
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
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        payments: { select: { method: true, amount: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.sale.count({ where }),
  ]);

  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("sales.create", async (req, ctx) => {
  const input = await parseJson(req, saleCreateSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required to record a sale");

  if (input.clientRequestId) {
    const existingSale = await prisma.sale.findUnique({
      where: { clientRequestId: input.clientRequestId },
      include: { items: true, payments: true, customer: true, branch: true, user: { select: { id: true, name: true } } },
    });
    if (existingSale) {
      if (existingSale.branchId !== branchId || existingSale.userId !== ctx.user.id) {
        throw new ApiError(409, "This offline sale request has already been used");
      }
      return ok(existingSale);
    }
  }

  if (
    input.offlineSync &&
    (!input.clientCreatedAt || !isValidOfflineSaleTimestamp(input.clientCreatedAt))
  ) {
    throw new ApiError(400, "Offline sale time must be within the supported sync window");
  }

  const offlinePrices = new Map<string, { unitPrice: number; unitCost?: number; taxRate: number }>();
  if (input.offlineSync) {
    for (const item of input.items) {
      const snapshot = item.offlinePriceToken
        ? verifyOfflinePriceToken(item.offlinePriceToken)
        : null;
      if (
        !snapshot ||
        snapshot.variantId !== item.variantId ||
        snapshot.branchId !== branchId ||
        snapshot.userId !== ctx.user.id
      ) {
        throw new ApiError(409, "Offline price data is missing, expired, or does not match this sale");
      }
      offlinePrices.set(item.variantId, {
        unitPrice: snapshot.unitPrice,
        unitCost: snapshot.unitCost,
        taxRate: snapshot.taxRate,
      });
    }
  }

  const variantIds = Array.from(new Set(input.items.map((item) => item.variantId)));
  const variantMap = await loadVariants(variantIds, input.offlineSync);
  if (variantMap.size !== variantIds.length) {
    throw new ApiError(400, "One or more items are unavailable");
  }

  // Build cart lines using authoritative DB prices (client prices are never trusted).
  const cartInput = input.items.map((item) => {
    const variant = variantMap.get(item.variantId)!;
    const offlinePrice = offlinePrices.get(item.variantId);
    return {
      unitPrice: offlinePrice?.unitPrice ?? variant.price,
      quantity: item.quantity,
      discount: item.discount,
      taxRate: offlinePrice?.taxRate ?? variant.taxRate,
    };
  });
  const totals = computeCart(cartInput, input.cartDiscount);

  const isCompleted = input.status === SALE_STATUS.COMPLETED;
  const paidTotal = sumPayments(input.payments);
  const isCreditSale = isCompleted && input.creditSale;
  if (input.creditSale && input.status !== SALE_STATUS.COMPLETED) {
    throw new ApiError(400, "A credit sale must be completed at checkout");
  }
  if (input.creditSale && input.offlineSync) {
    throw new ApiError(400, "Credit sales must be recorded while online");
  }
  if (input.creditSale && !input.customerId) {
    throw new ApiError(400, "Select a customer for a credit sale");
  }
  if (isCompleted && paidTotal < totals.total && !input.creditSale) {
    throw new ApiError(400, "Payment does not cover the total amount");
  }
  if (isCreditSale && paidTotal >= totals.total) {
    throw new ApiError(400, "Credit sales must have an outstanding balance");
  }
  if (isCreditSale && paidTotal > totals.total) {
    throw new ApiError(400, "Payments cannot exceed the invoice total for a credit sale");
  }
  const changeDue = isCompleted ? computeChange(paidTotal, totals.total) : 0;
  let syncReviewRequired = false;

  if (input.customerId) {
    const customer = await prisma.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) throw new ApiError(400, "Customer not found");
  }

  const reference = await generateReference("SALE", "sale");

  const sale = await prisma.$transaction(async (tx) => {
    // Deduct stock only for completed sales, always with a movement record.
    if (isCompleted) {
      for (let index = 0; index < input.items.length; index += 1) {
        const item = input.items[index];
        const variant = variantMap.get(item.variantId)!;
        if (!variant.trackInventory) continue;

        const inventory = await tx.inventoryItem.findUnique({
          where: { variantId_branchId: { variantId: item.variantId, branchId } },
        });
        const current = inventory?.quantity ?? 0;
        if (current < item.quantity && !input.offlineSync) {
          throw new ApiError(400, `Insufficient stock for ${displayName(variant)}`);
        }
        if (current < item.quantity) syncReviewRequired = true;
        const next = current - item.quantity;
        if (inventory) {
          await tx.inventoryItem.update({ where: { id: inventory.id }, data: { quantity: next } });
        } else {
          await tx.inventoryItem.create({
            data: { variantId: item.variantId, branchId, quantity: next },
          });
        }
        await tx.stockMovement.create({
          data: {
            variantId: item.variantId,
            branchId,
            type: STOCK_MOVEMENT_TYPE.SALE,
            quantity: -item.quantity,
            balanceAfter: next,
            referenceType: "Sale",
            referenceId: reference,
            userId: ctx.user.id,
          },
        });
      }
    }

    return tx.sale.create({
      data: {
        reference,
        clientRequestId: input.clientRequestId,
        branchId,
        userId: ctx.user.id,
        customerId: input.customerId,
        status: input.status,
        notes: input.notes,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        paidTotal: isCompleted ? paidTotal : 0,
        changeDue,
        fulfillmentStatus: isCompleted ? "PENDING" : null,
        creditDueAt: isCreditSale
          ? new Date(Date.now() + input.creditDays * 24 * 60 * 60 * 1000)
          : null,
        syncReviewRequired,
        ...(input.offlineSync && input.clientCreatedAt
          ? { createdAt: new Date(input.clientCreatedAt) }
          : {}),
        items: {
          create: input.items.map((item, index) => {
            const variant = variantMap.get(item.variantId)!;
            const line = totals.lines[index];
            return {
              variantId: item.variantId,
              name: displayName(variant),
              sku: variant.sku,
              quantity: item.quantity,
              unitPrice: cartInput[index].unitPrice,
              unitCostAtSale: offlinePrices.has(item.variantId)
                ? offlinePrices.get(item.variantId)?.unitCost ?? null
                : variant.cost,
              discount: line.discount + line.cartDiscount,
              taxRate: line.taxRate,
              taxAmount: line.tax,
              lineTotal: line.total,
            };
          }),
        },
        payments: {
          create: (() => {
            let remainingBalance = isCreditSale ? totals.total : 0;
            return input.payments.map((payment) => {
              remainingBalance = Math.max(0, remainingBalance - payment.amount);
              return {
                method: payment.method,
                amount: payment.amount,
                reference: payment.reference,
                type: isCreditSale ? "CREDIT_INITIAL" : "SALE",
                collectedById: ctx.user.id,
                balanceAfter: remainingBalance,
              };
            });
          })(),
        },
        ...(isCompleted
          ? { orderStatusHistory: { create: { toStatus: "PENDING", userId: ctx.user.id } } }
          : {}),
      },
      include: { items: true, payments: true, customer: true, branch: true, user: { select: { id: true, name: true } } },
    });
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "SALE",
    entity: "Sale",
    entityId: sale.id,
    after: { reference: sale.reference, total: sale.total, status: sale.status },
    ...meta,
  });

  return created(sale);
});
