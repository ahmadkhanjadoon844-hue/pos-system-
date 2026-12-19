import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { parseRange } from "@/lib/reports";

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const scope = branchId ? { branchId } : {};
  const sales = await prisma.sale.findMany({
    where: {
      status: { in: [...REPORTABLE_SALE_STATUS] },
      ...scope,
      createdAt: { gte: from, lte: to },
    },
    select: { userId: true, total: true, paidTotal: true, createdAt: true },
  });
  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(new Set(sales.map((sale) => sale.userId))) } },
    select: { id: true, name: true, email: true, branchId: true },
  });
  const map = new Map<string, { userId: string; name: string; email: string; sales: number; orders: number; paid: number }>();
  for (const sale of sales) {
    const user = users.find((item) => item.id === sale.userId);
    if (!user) continue;
    const row = map.get(sale.userId) ?? {
      userId: sale.userId,
      name: user.name,
      email: user.email,
      sales: 0,
      orders: 0,
      paid: 0,
    };
    row.sales += sale.total;
    row.orders += 1;
    row.paid += sale.paidTotal;
    map.set(sale.userId, row);
  }
  return ok({
    range: { from, to },
    data: Array.from(map.values()).sort((a, b) => b.sales - a.sales),
  });
});
