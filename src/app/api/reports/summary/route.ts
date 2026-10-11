import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";

export const GET = withAuth("dashboard.view", async (req: NextRequest, ctx) => {
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sevenDaysAgo = new Date(startOfToday);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const completedScope = { status: { in: [...REPORTABLE_SALE_STATUS] }, ...scope };

  const [todayAgg, totalAgg, customersCount, productsCount, activeProducts] = await Promise.all([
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
    prisma.customer.count(),
    prisma.product.count({ where: { isActive: true } }),
    prisma.product.count(),
  ]);

  const [recentSales, recentActivity, lowStockRows, recentPeriodSales, variants] = await Promise.all([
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
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.inventoryItem.findMany({
      where: { ...scope, reorderLevel: { gt: 0 } },
      select: { quantity: true, reorderLevel: true },
    }),
    prisma.sale.findMany({
      where: { ...completedScope, createdAt: { gte: sevenDaysAgo } },
      select: { total: true, createdAt: true },
    }),
    prisma.productVariant.findMany({
      select: { cost: true, price: true, inventory: { select: { quantity: true } } },
    }),
  ]);

  const lowStockCount = lowStockRows.filter((row) => row.quantity <= row.reorderLevel).length;

  // Revenue series for the last 7 days.
  const buckets: { date: string; total: number }[] = [];
  for (let i = 0; i < 7; i += 1) {
    const day = new Date(sevenDaysAgo);
    day.setDate(day.getDate() + i);
    buckets.push({ date: day.toISOString().slice(0, 10), total: 0 });
  }
  for (const sale of recentPeriodSales) {
    const key = sale.createdAt.toISOString().slice(0, 10);
    const bucket = buckets.find((b) => b.date === key);
    if (bucket) bucket.total += sale.total;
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
    today: { total: todayAgg._sum.total ?? 0, orders: todayAgg._count._all },
    totals: { total: totalAgg._sum.total ?? 0, orders: totalAgg._count._all },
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
    recentActivity,
  });
});
