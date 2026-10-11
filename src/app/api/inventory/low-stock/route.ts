import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("inventory.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const rows = await prisma.inventoryItem.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
      reorderLevel: { gt: 0 },
    },
    orderBy: { quantity: "asc" },
    include: {
      branch: { select: { id: true, name: true } },
      variant: {
        include: { product: { select: { id: true, name: true, unit: true } } },
      },
    },
  });

  const data = rows.filter((row) => row.quantity <= row.reorderLevel);
  return ok({ data });
});
