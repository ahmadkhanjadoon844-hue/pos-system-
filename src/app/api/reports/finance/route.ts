import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { parseRange } from "@/lib/reports";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};
  const range = { gte: from, lte: to };

  const reportableStatus = { in: [...REPORTABLE_SALE_STATUS] };

  const [salesAgg, returnsAgg, purchasesAgg, expensesAgg, saleItems] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { total: true, taxTotal: true, discountTotal: true },
      where: { status: reportableStatus, ...scope, createdAt: range },
    }),
    prisma.return.aggregate({
      _sum: { total: true },
      where: { status: "COMPLETED", ...scope, createdAt: range },
    }),
    prisma.purchase.aggregate({
      _sum: { total: true },
      where: { status: "RECEIVED", ...scope, receivedAt: range },
    }),
    prisma.expense.aggregate({
      _sum: { amount: true },
      where: { ...scope, incurredAt: range },
    }),
    prisma.saleItem.findMany({
      where: { sale: { status: reportableStatus, ...scope, createdAt: range } },
      select: { quantity: true, lineTotal: true, taxAmount: true, variant: { select: { cost: true } } },
    }),
  ]);

  const salesTotal = salesAgg._sum.total ?? 0;
  const taxTotal = salesAgg._sum.taxTotal ?? 0;
  const discountTotal = salesAgg._sum.discountTotal ?? 0;
  const returnsTotal = returnsAgg._sum.total ?? 0;
  const purchasesTotal = purchasesAgg._sum.total ?? 0;
  const expensesTotal = expensesAgg._sum.amount ?? 0;

  const costOfGoods = Math.round(
    saleItems.reduce((sum, item) => sum + item.quantity * item.variant.cost, 0),
  );

  // Net revenue excludes tax and refunds; gross profit = net revenue - COGS.
  const netRevenue = salesTotal - taxTotal - returnsTotal;
  const grossProfit = netRevenue - costOfGoods;
  const netProfit = grossProfit - expensesTotal;

  return ok({
    range: { from, to },
    revenue: {
      grossSales: salesTotal,
      tax: taxTotal,
      discounts: discountTotal,
      refunds: returnsTotal,
      netRevenue,
    },
    costs: {
      costOfGoods,
      purchases: purchasesTotal,
      expenses: expensesTotal,
      grossProfit,
      netProfit,
    },
  });
});
