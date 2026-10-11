import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { saleCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { computeCart, computeChange, sumPayments } from "@/lib/pos";
import { SALE_STATUS, STOCK_MOVEMENT_TYPE } from "@/lib/constants";
import { generateReference } from "@/lib/sequence";

interface CheckoutVariant {
  id: string;
  name: string;
  sku: string;
  price: number;
  productId: string;
  productName: string;
  trackInventory: boolean;
  taxRate: number;
}

async function loadVariants(variantIds: string[]): Promise<Map<string, CheckoutVariant>> {
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds }, isActive: true },
    include: { product: { include: { taxRate: true } } },
  });
  const map = new Map<string, CheckoutVariant>();
  for (const variant of variants) {
    map.set(variant.id, {
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      price: variant.price,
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

  const variantIds = Array.from(new Set(input.items.map((item) => item.variantId)));
  const variantMap = await loadVariants(variantIds);
  if (variantMap.size !== variantIds.length) {
    throw new ApiError(400, "One or more items are unavailable");
  }

  // Build cart lines using authoritative DB prices (client prices are never trusted).
  const cartInput = input.items.map((item) => {
    const variant = variantMap.get(item.variantId)!;
    return {
      unitPrice: variant.price,
      quantity: item.quantity,
      discount: item.discount,
      taxRate: variant.taxRate,
    };
  });
  const totals = computeCart(cartInput, input.cartDiscount);

  const isCompleted = input.status === SALE_STATUS.COMPLETED;
  const paidTotal = sumPayments(input.payments);
  if (isCompleted && paidTotal < totals.total) {
    throw new ApiError(400, "Payment does not cover the total amount");
  }
  const changeDue = isCompleted ? computeChange(paidTotal, totals.total) : 0;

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
        if (current < item.quantity) {
          throw new ApiError(400, `Insufficient stock for ${displayName(variant)}`);
        }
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
        items: {
          create: input.items.map((item, index) => {
            const variant = variantMap.get(item.variantId)!;
            const line = totals.lines[index];
            return {
              variantId: item.variantId,
              name: displayName(variant),
              sku: variant.sku,
              quantity: item.quantity,
              unitPrice: variant.price,
              discount: line.discount + line.cartDiscount,
              taxRate: line.taxRate,
              taxAmount: line.tax,
              lineTotal: line.total,
            };
          }),
        },
        payments: {
          create: input.payments.map((payment) => ({
            method: payment.method,
            amount: payment.amount,
            reference: payment.reference,
          })),
        },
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
