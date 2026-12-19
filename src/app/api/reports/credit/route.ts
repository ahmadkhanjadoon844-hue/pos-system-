import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { outstandingCreditBalance } from "@/lib/credit";
import { bucketKey, bucketKeysInRange, parseGroupBy, parseRange } from "@/lib/reports";

export const GET = withAuth("dashboard.view", async (req: NextRequest, ctx) => {
  const params = req.nextUrl.searchParams;
  const { from, to } = parseRange(params, 30);
  const groupBy = parseGroupBy(params.get("groupBy"));
  const branchId = resolveBranchId(ctx.user, params.get("branchId"), "branches.update");
  const branchScope = branchId ? { branchId } : {};
  const status = { in: [...REPORTABLE_SALE_STATUS] };

  const [creditSales, creditPayments, openCreditSales] = await Promise.all([
    prisma.sale.findMany({
      where: {
        ...branchScope,
        status,
        creditDueAt: { not: null },
        createdAt: { gte: from, lte: to },
      },
      select: { total: true, createdAt: true },
    }),
    prisma.payment.findMany({
      where: {
        type: { in: ["CREDIT_INITIAL", "CREDIT_COLLECTION"] },
        createdAt: { gte: from, lte: to },
        sale: { ...branchScope, status, creditDueAt: { not: null } },
      },
      select: { amount: true, createdAt: true },
    }),
    prisma.sale.findMany({
      where: { ...branchScope, status, creditDueAt: { not: null } },
      select: {
        total: true,
        paidTotal: true,
        creditDueAt: true,
        returns: { where: { status: "COMPLETED" }, select: { total: true } },
      },
    }),
  ]);

  const now = new Date();
  const series = bucketKeysInRange(from, to, groupBy).map((date) => ({
    date,
    creditSales: 0,
    paymentsCollected: 0,
  }));
  const seriesByDate = new Map(series.map((point) => [point.date, point]));
  for (const sale of creditSales) {
    const point = seriesByDate.get(bucketKey(sale.createdAt, groupBy));
    if (point) point.creditSales += sale.total;
  }
  for (const payment of creditPayments) {
    const point = seriesByDate.get(bucketKey(payment.createdAt, groupBy));
    if (point) point.paymentsCollected += payment.amount;
  }

  let outstanding = 0;
  let overdue = 0;
  for (const sale of openCreditSales) {
    const returned = sale.returns.reduce((sum, item) => sum + item.total, 0);
    const balance = outstandingCreditBalance(sale.total, sale.paidTotal, returned);
    outstanding += balance;
    if (sale.creditDueAt !== null && sale.creditDueAt < now) overdue += balance;
  }

  return ok({
    from,
    to,
    groupBy,
    totals: {
      creditSales: creditSales.reduce((sum, sale) => sum + sale.total, 0),
      outstanding,
      paymentsCollected: creditPayments.reduce((sum, payment) => sum + payment.amount, 0),
      overdue,
    },
    series,
  });
});
