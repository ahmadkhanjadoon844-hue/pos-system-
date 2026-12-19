import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { parseRange } from "@/lib/reports";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { netCostOfGoods, netRevenueAfterReturns } from "@/lib/returns";

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};
  const range = { gte: from, lte: to };

  const reportableStatus = { in: [...REPORTABLE_SALE_STATUS] };

  const [salesAgg, returnsAgg, refundedTaxAgg, purchasesAgg, expensesAgg, saleItems, returnedItems] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { total: true, taxTotal: true, discountTotal: true },
      where: { status: reportableStatus, ...scope, createdAt: range },
    }),
    prisma.return.aggregate({
      _sum: { total: true, creditApplied: true },
      where: { status: "COMPLETED", ...scope, createdAt: range },
    }),
    prisma.returnItem.aggregate({
      _sum: { taxAmount: true },
      where: { return: { status: "COMPLETED", ...scope, createdAt: range } },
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
      select: { quantity: true, unitCostAtSale: true, variant: { select: { cost: true } } },
    }),
    prisma.returnItem.findMany({
      where: {
        restock: true,
        return: { status: "COMPLETED", ...scope, createdAt: range },
      },
      select: {
        quantity: true,
        saleItem: { select: { unitCostAtSale: true } },
        variant: { select: { cost: true } },
      },
    }),
  ]);

  const salesTotal = salesAgg._sum.total ?? 0;
  const taxTotal = salesAgg._sum.taxTotal ?? 0;
  const discountTotal = salesAgg._sum.discountTotal ?? 0;
  const returnsTotal = returnsAgg._sum.total ?? 0;
  const cashRefundsTotal = returnsTotal - (returnsAgg._sum.creditApplied ?? 0);
  const refundedTax = refundedTaxAgg._sum.taxAmount ?? 0;
  const purchasesTotal = purchasesAgg._sum.total ?? 0;
  const expensesTotal = expensesAgg._sum.amount ?? 0;

  let estimatedCostLines = 0;
  const soldCostOfGoods = Math.round(
    saleItems.reduce((sum, item) => {
      const unitCost = item.unitCostAtSale ?? item.variant.cost;
      if (item.unitCostAtSale === null) estimatedCostLines += 1;
      return sum + item.quantity * unitCost;
    }, 0),
  );
  const returnedCost = Math.round(
    returnedItems.reduce((sum, item) => {
      const unitCost = item.saleItem?.unitCostAtSale ?? item.variant.cost;
      if (item.saleItem?.unitCostAtSale == null) estimatedCostLines += 1;
      return sum + item.quantity * unitCost;
    }, 0),
  );
  const costOfGoods = netCostOfGoods(soldCostOfGoods, returnedCost);

  const netTax = taxTotal - refundedTax;
  const netRevenue = netRevenueAfterReturns(salesTotal, taxTotal, returnsTotal, refundedTax);
  const grossProfit = netRevenue - costOfGoods;
  const netProfit = grossProfit - expensesTotal;

  return ok({
    range: { from, to },
    revenue: {
      grossSales: salesTotal,
      tax: netTax,
      refundedTax,
      discounts: discountTotal,
      refunds: cashRefundsTotal,
      netRevenue,
    },
    costs: {
      costOfGoods,
      returnedCost,
      purchases: purchasesTotal,
      expenses: expensesTotal,
      grossProfit,
      netProfit,
    },
    estimatedCostLines,
  });
});
