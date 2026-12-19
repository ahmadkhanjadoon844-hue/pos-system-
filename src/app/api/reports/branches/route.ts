import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { parseRange } from "@/lib/reports";

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const selectedBranch = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const sales = await prisma.sale.findMany({
    where: {
      status: { in: [...REPORTABLE_SALE_STATUS] },
      ...(selectedBranch ? { branchId: selectedBranch } : {}),
      createdAt: { gte: from, lte: to },
    },
    select: { branchId: true, total: true },
  });
  const branchIds = Array.from(new Set(sales.map((sale) => sale.branchId)));
  const branches = await prisma.branch.findMany({
    where: { id: { in: selectedBranch ? [selectedBranch] : branchIds } },
    select: { id: true, name: true, code: true },
  });
  const data = branches.map((branch) => {
    const branchSales = sales.filter((sale) => sale.branchId === branch.id);
    return {
      id: branch.id,
      name: branch.name,
      code: branch.code,
      sales: branchSales.reduce((sum, sale) => sum + sale.total, 0),
      orders: branchSales.length,
    };
  }).sort((a, b) => b.sales - a.sales);
  return ok({ range: { from, to }, data });
});
