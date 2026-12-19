import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { bucketKey, bucketKeysInRange, parseGroupBy, parseRange } from "@/lib/reports";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";

interface TimelinePoint {
  bucket: string;
  netRevenue: number;
  grossProfit: number;
  netProfit: number;
  refunds: number;
  expenses: number;
  orders: number;
}

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const searchParams = req.nextUrl.searchParams;
  const { from, to } = parseRange(searchParams, 30);
  const groupBy = parseGroupBy(searchParams.get("groupBy"));
  const branchId = resolveBranchId(ctx.user, searchParams.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};
  const saleScope = {
    status: { in: [...REPORTABLE_SALE_STATUS] },
    ...scope,
    createdAt: { gte: from, lte: to },
  };
  const returnScope = { status: "COMPLETED", ...scope, createdAt: { gte: from, lte: to } };
  const bucketKeys = bucketKeysInRange(from, to, groupBy);
  const [sales, returns, expenses] = await Promise.all([
    prisma.sale.findMany({
      where: saleScope,
      select: {
        createdAt: true,
        total: true,
        taxTotal: true,
        items: {
          select: {
            quantity: true,
            unitCostAtSale: true,
            variant: { select: { cost: true } },
          },
        },
      },
    }),
    prisma.return.findMany({
      where: returnScope,
      select: {
        createdAt: true,
        total: true,
        creditApplied: true,
        items: {
          select: {
            quantity: true,
            lineTotal: true,
            taxAmount: true,
            restock: true,
            saleItem: { select: { unitCostAtSale: true } },
            variant: { select: { cost: true } },
          },
        },
      },
    }),
    prisma.expense.findMany({
      where: { ...scope, incurredAt: { gte: from, lte: to } },
      select: { incurredAt: true, amount: true },
    }),
  ]);

  const points = new Map<string, TimelinePoint>(
    bucketKeys.map((bucket) => [
      bucket,
      { bucket, netRevenue: 0, grossProfit: 0, netProfit: 0, refunds: 0, expenses: 0, orders: 0 },
    ]),
  );
  let estimatedCostLines = 0;

  for (const sale of sales) {
    const point = points.get(bucketKey(sale.createdAt, groupBy));
    if (!point) continue;
    const costOfGoods = sale.items.reduce((sum, item) => {
      const unitCost = item.unitCostAtSale ?? item.variant.cost;
      if (item.unitCostAtSale === null) estimatedCostLines += 1;
      return sum + item.quantity * unitCost;
    }, 0);
    point.netRevenue += sale.total - sale.taxTotal;
    point.grossProfit += sale.total - sale.taxTotal - costOfGoods;
    point.orders += 1;
  }

  for (const refund of returns) {
    const point = points.get(bucketKey(refund.createdAt, groupBy));
    if (!point) continue;
    const refundedTax = refund.items.reduce((sum, item) => sum + item.taxAmount, 0);
    const restockedCost = refund.items.reduce((sum, item) => {
      if (!item.restock) return sum;
      const unitCost = item.saleItem?.unitCostAtSale ?? item.variant.cost;
      if (item.saleItem?.unitCostAtSale == null) estimatedCostLines += 1;
      return sum + item.quantity * unitCost;
    }, 0);
    point.refunds += refund.total - refund.creditApplied;
    point.netRevenue -= refund.total - refundedTax;
    point.grossProfit -= refund.total - refundedTax;
    point.grossProfit += restockedCost;
  }

  for (const expense of expenses) {
    const point = points.get(bucketKey(expense.incurredAt, groupBy));
    if (point) point.expenses += expense.amount;
  }

  const series = Array.from(points.values());
  for (const point of series) point.netProfit = point.grossProfit - point.expenses;
  const totals = series.reduce(
    (sum, point) => ({
      netRevenue: sum.netRevenue + point.netRevenue,
      grossProfit: sum.grossProfit + point.grossProfit,
      netProfit: sum.netProfit + point.netProfit,
      refunds: sum.refunds + point.refunds,
      expenses: sum.expenses + point.expenses,
      orders: sum.orders + point.orders,
    }),
    { netRevenue: 0, grossProfit: 0, netProfit: 0, refunds: 0, expenses: 0, orders: 0 },
  );

  return ok({ range: { from, to }, groupBy, series, totals, estimatedCostLines });
});
