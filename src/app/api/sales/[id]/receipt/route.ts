import prisma from "@/lib/db";
import { ApiError, handleError, ok, withAuth } from "@/lib/api";

/** Structured receipt/invoice payload for printing. */
export const GET = withAuth("sales.view", async (_req, ctx) => {
  try {
    const sale = await prisma.sale.findUnique({
      where: { id: ctx.params.id },
      include: {
        customer: true,
        branch: true,
        user: { select: { name: true } },
        items: true,
        payments: true,
        returns: { select: { id: true, reference: true, total: true, createdAt: true } },
      },
    });
    if (!sale) throw new ApiError(404, "Sale not found");

    return ok({
      reference: sale.reference,
      date: sale.createdAt,
      status: sale.status,
      currency: "USD",
      branch: {
        name: sale.branch.name,
        address: sale.branch.address,
        phone: sale.branch.phone,
      },
      cashier: sale.user.name,
      customer: sale.customer
        ? { name: sale.customer.name, phone: sale.customer.phone, email: sale.customer.email }
        : null,
      items: sale.items.map((item) => ({
        name: item.name,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount,
        taxRate: item.taxRate,
        taxAmount: item.taxAmount,
        lineTotal: item.lineTotal,
      })),
      payments: sale.payments.map((payment) => ({
        method: payment.method,
        amount: payment.amount,
        reference: payment.reference,
      })),
      totals: {
        subtotal: sale.subtotal,
        discountTotal: sale.discountTotal,
        taxTotal: sale.taxTotal,
        total: sale.total,
        paidTotal: sale.paidTotal,
        changeDue: sale.changeDue,
      },
      returns: sale.returns,
    });
  } catch (error) {
    return handleError(error);
  }
});
