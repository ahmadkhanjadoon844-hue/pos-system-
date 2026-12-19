import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { getPagination, ok, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { outstandingCreditBalance } from "@/lib/credit";
import { parseRange } from "@/lib/reports";

export const GET = withAuth("sales.view", async (req: NextRequest, ctx) => {
  const params = req.nextUrl.searchParams;
  const query = params.get("q")?.trim();
  const overdueOnly = params.get("overdue") === "true";
  const includeSettled = params.get("settled") === "true";
  const branchId = resolveBranchId(ctx.user, params.get("branchId"), "branches.update");
  const range = params.has("from") || params.has("to") ? parseRange(params, 30) : null;
  const now = new Date();
  const where = {
    ...(branchId ? { branchId } : {}),
    status: { in: [...REPORTABLE_SALE_STATUS] },
    creditDueAt: { not: null, ...(overdueOnly ? { lt: now } : {}) },
    ...(range ? { createdAt: { gte: range.from, lte: range.to } } : {}),
    ...(query
      ? {
          OR: [
            { reference: { contains: query } },
            {
              customer: {
                is: {
                  OR: [
                    { name: { contains: query } },
                    { phone: { contains: query } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  };

  const candidates = await prisma.sale.findMany({
    where,
    orderBy: [{ creditDueAt: "asc" }, { createdAt: "desc" }],
    include: {
      customer: { select: { id: true, name: true, phone: true } },
      user: { select: { name: true } },
      payments: { orderBy: { createdAt: "asc" } },
      returns: { where: { status: "COMPLETED" }, select: { total: true } },
      _count: { select: { items: true } },
    },
  });

  const invoices = candidates
    .map((sale) => {
      const returnedTotal = sale.returns.reduce((sum, item) => sum + item.total, 0);
      const balance = outstandingCreditBalance(sale.total, sale.paidTotal, returnedTotal);
      return {
        id: sale.id,
        reference: sale.reference,
        purchaseDate: sale.createdAt,
        dueDate: sale.creditDueAt,
        total: sale.total,
        paid: sale.paidTotal,
        returned: returnedTotal,
        balance,
        overdue: sale.creditDueAt !== null && sale.creditDueAt < now && balance > 0,
        customer: sale.customer,
        cashier: sale.user.name,
        itemCount: sale._count.items,
        payments: sale.payments,
      };
    })
    .filter((sale) => (includeSettled || sale.balance > 0) && (!overdueOnly || sale.overdue));
  const openInvoices = invoices.filter((invoice) => invoice.balance > 0);

  const { page, pageSize, skip, take } = getPagination(params);
  return ok({
    data: invoices.slice(skip, skip + take),
    page,
    pageSize,
    total: invoices.length,
    totalPages: Math.max(1, Math.ceil(invoices.length / pageSize)),
    summary: {
      invoiceCount: openInvoices.length,
      creditSales: openInvoices.reduce((sum, invoice) => sum + invoice.total, 0),
      paid: openInvoices.reduce((sum, invoice) => sum + invoice.paid, 0),
      outstanding: openInvoices.reduce((sum, invoice) => sum + invoice.balance, 0),
      overdue: openInvoices.filter((invoice) => invoice.overdue).reduce((sum, invoice) => sum + invoice.balance, 0),
    },
  });
});
