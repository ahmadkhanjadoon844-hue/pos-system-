import prisma from "@/lib/db";
import { ApiError, handleError, ok, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("sales.view", async (req, ctx) => {
  try {
    const payment = await prisma.payment.findUnique({
      where: { id: ctx.params.id },
      include: {
        sale: {
          include: {
            customer: { select: { name: true, phone: true } },
            branch: { select: { id: true, name: true, address: true, phone: true, logoUrl: true } },
          },
        },
      },
    });
    if (!payment || payment.type !== "CREDIT_COLLECTION" || !payment.receiptReference) {
      throw new ApiError(404, "Credit payment receipt not found");
    }
    const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
    if (branchId && payment.sale.branchId !== branchId) throw new ApiError(404, "Credit payment receipt not found");

    const cashier = payment.collectedById
      ? await prisma.user.findUnique({ where: { id: payment.collectedById }, select: { name: true } })
      : null;
    return ok({
      receiptReference: payment.receiptReference,
      invoiceReference: payment.sale.reference,
      date: payment.createdAt,
      method: payment.method,
      amount: payment.amount,
      externalReference: payment.reference,
      balanceAfter: payment.balanceAfter,
      customer: payment.sale.customer,
      branch: payment.sale.branch,
      cashier: cashier?.name ?? "Staff",
    });
  } catch (error) {
    return handleError(error);
  }
});
