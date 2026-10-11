import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { parseRange } from "@/lib/reports";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";

const reportable = { in: [...REPORTABLE_SALE_STATUS] };

type BreakdownRow = { id: string; name: string; quantity: number; total: number; orders: number };

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const by = sp.get("by") ?? "product";
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const branchScope = branchId ? { branchId } : {};

  if (by === "cashier") {
    const groups = await prisma.sale.groupBy({
      by: ["userId"],
      where: { status: reportable, ...branchScope, createdAt: { gte: from, lte: to } },
      _sum: { total: true },
      _count: { _all: true },
    });
    const users = await prisma.user.findMany({
      where: { id: { in: groups.map((g) => g.userId) } },
      select: { id: true, name: true },
    });
    const data: BreakdownRow[] = groups
      .map((group) => ({
        id: group.userId,
        name: users.find((user) => user.id === group.userId)?.name ?? "Unknown",
        quantity: 0,
        total: group._sum.total ?? 0,
        orders: group._count._all,
      }))
      .sort((a, b) => b.total - a.total);
    return ok({ by, data });
  }

  if (by === "branch") {
    const groups = await prisma.sale.groupBy({
      by: ["branchId"],
      where: { status: reportable, createdAt: { gte: from, lte: to } },
      _sum: { total: true },
      _count: { _all: true },
    });
    const branches = await prisma.branch.findMany({
      where: { id: { in: groups.map((g) => g.branchId) } },
      select: { id: true, name: true },
    });
    const data: BreakdownRow[] = groups
      .map((group) => ({
        id: group.branchId,
        name: branches.find((branch) => branch.id === group.branchId)?.name ?? "Unknown",
        quantity: 0,
        total: group._sum.total ?? 0,
        orders: group._count._all,
      }))
      .sort((a, b) => b.total - a.total);
    return ok({ by, data });
  }

  // product / category — aggregate sale items in range.
  const items = await prisma.saleItem.findMany({
    where: {
      sale: { status: reportable, ...branchScope, createdAt: { gte: from, lte: to } },
    },
    select: {
      quantity: true,
      lineTotal: true,
      variant: {
        select: {
          productId: true,
          product: {
            select: {
              name: true,
              categoryId: true,
              category: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const map = new Map<string, BreakdownRow>();
  for (const item of items) {
    const isCategory = by === "category";
    const id = isCategory
      ? (item.variant.product.categoryId ?? "uncategorized")
      : item.variant.productId;
    const name = isCategory
      ? (item.variant.product.category?.name ?? "Uncategorized")
      : item.variant.product.name;
    const entry = map.get(id) ?? { id, name, quantity: 0, total: 0, orders: 0 };
    entry.quantity += item.quantity;
    entry.total += item.lineTotal;
    entry.orders += 1;
    map.set(id, entry);
  }

  const data = Array.from(map.values()).sort((a, b) => b.total - a.total).slice(0, 50);
  return ok({ by, data });
});
