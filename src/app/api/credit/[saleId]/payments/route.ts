import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { PAYMENT_METHOD, REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { outstandingCreditBalance, paymentBalanceAfterCollection } from "@/lib/credit";
import { creditPaymentSchema } from "@/lib/validation";
import { generateReference } from "@/lib/sequence";

const paymentInclude = {
  sale: {
    select: {
      id: true,
      reference: true,
      branchId: true,
      total: true,
      paidTotal: true,
      customer: { select: { id: true, name: true, phone: true } },
      returns: { where: { status: "COMPLETED" }, select: { total: true } },
    },
  },
} as const;

export const POST = withAuth("sales.create", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, creditPaymentSchema);
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const duplicate = await prisma.payment.findUnique({
    where: { clientRequestId: input.clientRequestId },
    include: paymentInclude,
  });
  if (duplicate) {
    if (
      duplicate.saleId !== ctx.params.saleId ||
      duplicate.amount !== input.amount ||
      duplicate.method !== input.method ||
      duplicate.reference !== input.reference ||
      duplicate.collectedById !== ctx.user.id ||
      (branchId && duplicate.sale.branchId !== branchId)
    ) {
      throw new ApiError(409, "This payment request has already been used");
    }
    const remainingBalance = outstandingCreditBalance(
      duplicate.sale.total,
      duplicate.sale.paidTotal,
      duplicate.sale.returns.reduce((sum, item) => sum + item.total, 0),
    );
    return ok({ ...duplicate, remainingBalance });
  }

  if (!Object.values(PAYMENT_METHOD).includes(input.method as (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD])) {
    throw new ApiError(400, "Unsupported payment method");
  }

  const receiptReference = await generateReference("PAY", "payment");
  const result = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: ctx.params.saleId },
      include: { returns: { where: { status: "COMPLETED" }, select: { total: true } } },
    });
    if (!sale) throw new ApiError(404, "Credit invoice not found");
    if (branchId && sale.branchId !== branchId) throw new ApiError(404, "Credit invoice not found");
    if (!sale.creditDueAt || sale.customerId === null || !REPORTABLE_SALE_STATUS.includes(sale.status as (typeof REPORTABLE_SALE_STATUS)[number])) {
      throw new ApiError(409, "This invoice is not eligible for credit collection");
    }

    const returnedTotal = sale.returns.reduce((sum, item) => sum + item.total, 0);
    const balance = outstandingCreditBalance(sale.total, sale.paidTotal, returnedTotal);
    if (balance <= 0) throw new ApiError(409, "This invoice has no outstanding balance");
    if (input.amount > balance) throw new ApiError(400, "Payment cannot exceed the remaining balance");

    const update = await tx.sale.updateMany({
      where: { id: sale.id, paidTotal: sale.paidTotal, creditDueAt: { not: null } },
      data: { paidTotal: { increment: input.amount } },
    });
    if (update.count !== 1) throw new ApiError(409, "Invoice balance changed; refresh and try again");

    return tx.payment.create({
      data: {
        saleId: sale.id,
        method: input.method,
        amount: input.amount,
        reference: input.reference,
        type: "CREDIT_COLLECTION",
        clientRequestId: input.clientRequestId,
        collectedById: ctx.user.id,
        receiptReference,
        balanceAfter: paymentBalanceAfterCollection(balance, input.amount),
      },
      include: {
        ...paymentInclude,
      },
    });
  }).catch(async (error: unknown) => {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      const existing = await prisma.payment.findUnique({
        where: { clientRequestId: input.clientRequestId },
        include: paymentInclude,
      });
      if (
        existing &&
        existing.saleId === ctx.params.saleId &&
        existing.amount === input.amount &&
        existing.method === input.method &&
        existing.reference === input.reference &&
        existing.collectedById === ctx.user.id &&
        (!branchId || existing.sale.branchId === branchId)
      ) {
        return { payment: existing, idempotent: true };
      }
      if (existing) throw new ApiError(409, "This payment request has already been used");
    }
    throw error;
  });

  const payment = "payment" in result ? result.payment : result;
  const idempotent = "payment" in result;
  const remainingBalance = outstandingCreditBalance(
    payment.sale.total,
    payment.sale.paidTotal,
    payment.sale.returns.reduce((sum, item) => sum + item.total, 0),
  );
  if (idempotent) return ok({ ...payment, remainingBalance });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "CreditPayment",
    entityId: payment.id,
    after: {
      receiptReference: payment.receiptReference,
      saleReference: payment.sale.reference,
      amount: payment.amount,
      remainingBalance,
    },
    ...meta,
  });

  return created({ ...payment, remainingBalance });
});
