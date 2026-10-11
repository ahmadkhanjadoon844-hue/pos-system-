import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { bucketKey, parseGroupBy, parseRange } from "@/lib/reports";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const groupBy = parseGroupBy(sp.get("groupBy"));
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const sales = await prisma.sale.findMany({
    where: {
      status: { in: [...REPORTABLE_SALE_STATUS] },
      ...(branchId ? { branchId } : {}),
      createdAt: { gte: from, lte: to },
    },
    select: { total: true, taxTotal: true, discountTotal: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  const map = new Map<string, { bucket: string; total: number; tax: number; discount: number; orders: number }>();
  for (const sale of sales) {
    const key = bucketKey(sale.createdAt, groupBy);
    const entry = map.get(key) ?? { bucket: key, total: 0, tax: 0, discount: 0, orders: 0 };
    entry.total += sale.total;
    entry.tax += sale.taxTotal;
    entry.discount += sale.discountTotal;
    entry.orders += 1;
    map.set(key, entry);
  }

  const series = Array.from(map.values()).sort((a, b) => a.bucket.localeCompare(b.bucket));
  const totals = sales.reduce(
    (acc, sale) => {
      acc.total += sale.total;
      acc.tax += sale.taxTotal;
      acc.discount += sale.discountTotal;
      acc.orders += 1;
      return acc;
    },
    { total: 0, tax: 0, discount: 0, orders: 0 },
  );
  const averageOrder = totals.orders > 0 ? Math.round(totals.total / totals.orders) : 0;

  return ok({ range: { from, to }, groupBy, series, totals, averageOrder });
});
