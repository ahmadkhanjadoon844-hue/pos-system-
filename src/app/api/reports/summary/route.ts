import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";

export const GET = withAuth("dashboard.view", async (req: NextRequest, ctx) => {
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};
  const period = req.nextUrl.searchParams.get("period") === "12m"
    ? "12m"
    : req.nextUrl.searchParams.get("period") === "30d"
      ? "30d"
      : "7d";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const seriesStart = new Date(startOfToday);
  if (period === "12m") {
    seriesStart.setUTCMonth(seriesStart.getUTCMonth() - 11, 1);
  } else {
    const days = period === "30d" ? 30 : 7;
    seriesStart.setDate(seriesStart.getDate() - (days - 1));
  }

  const completedScope = { status: { in: [...REPORTABLE_SALE_STATUS] }, ...scope };

  const [todayAgg, totalAgg, todayReturnsAgg, totalReturnsAgg, customersCount, productsCount, activeProducts] = await Promise.all([
    prisma.sale.aggregate({
      _sum: { total: true },
      _count: { _all: true },
      where: { ...completedScope, createdAt: { gte: startOfToday } },
    }),
    prisma.sale.aggregate({
      _sum: { total: true },
      _count: { _all: true },
      where: completedScope,
    }),
    prisma.return.aggregate({
      _sum: { total: true, creditApplied: true },
      where: { ...scope, status: "COMPLETED", createdAt: { gte: startOfToday } },
    }),
    prisma.return.aggregate({
      _sum: { total: true, creditApplied: true },
      where: { ...scope, status: "COMPLETED" },
    }),
    prisma.customer.count(),
    prisma.product.count({ where: { isActive: true } }),
    prisma.product.count(),
  ]);

  const [recentSales, lowStockRows, recentPeriodSales, recentPeriodReturns, variants] = await Promise.all([
    prisma.sale.findMany({
      where: scope,
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        customer: { select: { name: true } },
        user: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.inventoryItem.findMany({
      where: { ...scope, reorderLevel: { gt: 0 } },
      select: { quantity: true, reorderLevel: true },
    }),
    prisma.sale.findMany({
      where: { ...completedScope, createdAt: { gte: seriesStart } },
      select: { total: true, createdAt: true },
    }),
    prisma.return.findMany({
      where: { ...scope, status: "COMPLETED", createdAt: { gte: seriesStart } },
      select: { total: true, creditApplied: true, createdAt: true },
    }),
    prisma.productVariant.findMany({
      where: branchId
        ? { inventory: { some: { branchId } } }
        : {},
      select: {
        cost: true,
        price: true,
        inventory: {
          ...(branchId ? { where: { branchId } } : {}),
          select: { quantity: true },
        },
      },
    }),
  ]);

  const lowStockCount = lowStockRows.filter((row) => row.quantity <= row.reorderLevel).length;

  const buckets: { date: string; total: number; grossSales: number; refunds: number; orders: number }[] = [];
  if (period === "12m") {
    for (let i = 0; i < 12; i += 1) {
      const month = new Date(Date.UTC(seriesStart.getUTCFullYear(), seriesStart.getUTCMonth() + i, 1));
      buckets.push({
        date: `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}`,
        total: 0,
        grossSales: 0,
        refunds: 0,
        orders: 0,
      });
    }
  } else {
    const days = period === "30d" ? 30 : 7;
    for (let i = 0; i < days; i += 1) {
      const day = new Date(seriesStart);
      day.setDate(day.getDate() + i);
      buckets.push({
        date: day.toISOString().slice(0, 10),
        total: 0,
        grossSales: 0,
        refunds: 0,
        orders: 0,
      });
    }
  }
  for (const sale of recentPeriodSales) {
    const key = period === "12m"
      ? `${sale.createdAt.getUTCFullYear()}-${String(sale.createdAt.getUTCMonth() + 1).padStart(2, "0")}`
      : sale.createdAt.toISOString().slice(0, 10);
    const bucket = buckets.find((b) => b.date === key);
    if (bucket) {
      bucket.total += sale.total;
      bucket.grossSales += sale.total;
      bucket.orders += 1;
    }
  }
  for (const refund of recentPeriodReturns) {
    const key = period === "12m"
      ? `${refund.createdAt.getUTCFullYear()}-${String(refund.createdAt.getUTCMonth() + 1).padStart(2, "0")}`
      : refund.createdAt.toISOString().slice(0, 10);
    const bucket = buckets.find((item) => item.date === key);
    if (bucket) {
      bucket.total -= refund.total;
      bucket.refunds += refund.total - refund.creditApplied;
    }
  }

  let stockUnits = 0;
  let stockValueCost = 0;
  let stockValueRetail = 0;
  for (const variant of variants) {
    const quantity = variant.inventory.reduce((sum, row) => sum + row.quantity, 0);
    stockUnits += quantity;
    stockValueCost += quantity * variant.cost;
    stockValueRetail += quantity * variant.price;
  }

  return ok({
    today: {
      total: (todayAgg._sum.total ?? 0) - (todayReturnsAgg._sum.total ?? 0),
      grossSales: todayAgg._sum.total ?? 0,
      refunds: (todayReturnsAgg._sum.total ?? 0) - (todayReturnsAgg._sum.creditApplied ?? 0),
      orders: todayAgg._count._all,
    },
    totals: {
      total: (totalAgg._sum.total ?? 0) - (totalReturnsAgg._sum.total ?? 0),
      grossSales: totalAgg._sum.total ?? 0,
      refunds: (totalReturnsAgg._sum.total ?? 0) - (totalReturnsAgg._sum.creditApplied ?? 0),
      orders: totalAgg._count._all,
    },
    counts: {
      customers: customersCount,
      products: productsCount,
      activeProducts,
      lowStock: lowStockCount,
    },
    revenueSeries: buckets,
    inventory: {
      units: stockUnits,
      costValue: Math.round(stockValueCost),
      retailValue: Math.round(stockValueRetail),
    },
    recentSales,
  });
});
