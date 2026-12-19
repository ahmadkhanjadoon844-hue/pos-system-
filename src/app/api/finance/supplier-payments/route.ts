import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, getPagination, ok, paginated, parseJson, resolveBranchId, withAuth } from "@/lib/api";
import { z } from "zod";

const supplierPaymentSchema = z.object({
  clientRequestId: z.string().uuid().optional(),
  supplierId: z.string().min(1),
  purchaseId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  amount: z.number().int().positive(),
  method: z.enum(["CASH", "CARD", "BANK"]),
  reference: z.string().trim().max(200).optional().nullable(),
});

export const GET = withAuth("purchases.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const supplierId = sp.get("supplierId");
  const where = {
    ...(branchId ? { branchId } : {}),
    ...(supplierId ? { supplierId } : {}),
  };
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.supplierPayment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.supplierPayment.count({ where }),
  ]);
  const scope = where;
  const [purchases, payments] = await Promise.all([
    prisma.purchase.findMany({
      where: { ...scope, status: "RECEIVED" },
      select: { id: true, supplierId: true, total: true, branchId: true },
    }),
    prisma.supplierPayment.findMany({
      where: scope,
      select: { supplierId: true, purchaseId: true, amount: true, branchId: true },
    }),
  ]);
  const balanceBySupplier = new Map<string, number>();
  for (const purchase of purchases) {
    balanceBySupplier.set(purchase.supplierId, (balanceBySupplier.get(purchase.supplierId) ?? 0) + purchase.total);
  }
  for (const payment of payments) {
    balanceBySupplier.set(payment.supplierId, (balanceBySupplier.get(payment.supplierId) ?? 0) - payment.amount);
  }
  return ok({
    ...paginated(data, total, page, pageSize),
    balances: Array.from(balanceBySupplier.entries()).map(([supplierId, balance]) => ({
      supplierId,
      balance: Math.max(0, balance),
    })),
  });
});

export const POST = withAuth("purchases.update", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, supplierPaymentSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");
  const supplier = await prisma.supplier.findUnique({ where: { id: input.supplierId } });
  if (!supplier) throw new ApiError(404, "Supplier not found");
  const payment = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const duplicate = await tx.supplierPayment.findUnique({
        where: { clientRequestId: input.clientRequestId },
      });
      if (duplicate) {
        if (
          duplicate.supplierId !== input.supplierId ||
          duplicate.branchId !== branchId ||
          duplicate.amount !== input.amount ||
          duplicate.method !== input.method ||
          duplicate.userId !== ctx.user.id
        ) throw new ApiError(409, "This supplier payment request has already been used");
        return duplicate;
      }
    }

    if (input.purchaseId) {
      const purchase = await tx.purchase.findFirst({
        where: { id: input.purchaseId, branchId, supplierId: input.supplierId },
      });
      if (!purchase) throw new ApiError(404, "Purchase not found");
      if (purchase.status !== "RECEIVED") throw new ApiError(400, "Payments can only be applied to received purchases");
      const purchasePayments = await tx.supplierPayment.aggregate({
        where: { purchaseId: input.purchaseId, branchId },
        _sum: { amount: true },
      });
      const purchasePaid = purchasePayments._sum.amount ?? 0;
      if (purchasePaid + input.amount > purchase.total) {
        throw new ApiError(400, "Supplier payment exceeds the purchase balance");
      }
    } else {
      const [receivedPurchases, supplierPayments] = await Promise.all([
        tx.purchase.aggregate({
          where: { supplierId: input.supplierId, branchId, status: "RECEIVED" },
          _sum: { total: true },
        }),
        tx.supplierPayment.aggregate({
          where: { supplierId: input.supplierId, branchId },
          _sum: { amount: true },
        }),
      ]);
      const balance = (receivedPurchases._sum.total ?? 0) - (supplierPayments._sum.amount ?? 0);
      if (input.amount > balance) {
        throw new ApiError(400, "Supplier payment exceeds the supplier balance");
      }
    }

    return tx.supplierPayment.create({
      data: {
        supplierId: input.supplierId,
        branchId,
        userId: ctx.user.id,
        purchaseId: input.purchaseId,
        amount: input.amount,
        method: input.method,
        reference: input.reference,
        clientRequestId: input.clientRequestId,
      },
    });
  });
  return created(payment);
});
