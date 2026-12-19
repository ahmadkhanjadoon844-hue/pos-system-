import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, getPagination, ok, paginated, parseJson, resolveBranchId, withAuth } from "@/lib/api";
import { z } from "zod";
import { calculateCashDifference, calculateExpectedCash } from "@/lib/phase3";

const reconciliationSchema = z.object({
  branchId: z.string().optional().nullable(),
  periodStart: z.string().datetime({ offset: true }),
  periodEnd: z.string().datetime({ offset: true }),
  countedCash: z.number().int().min(0),
  note: z.string().trim().max(500).optional().nullable(),
}).refine((input) => new Date(input.periodEnd) > new Date(input.periodStart), "Period end must be after period start");

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const where = branchId ? { branchId } : {};
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.cashReconciliation.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.cashReconciliation.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, reconciliationSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");

  const record = await prisma.$transaction(async (tx) => {
    const [payments, refunds] = await Promise.all([
      tx.payment.findMany({
        where: {
          method: "CASH",
          createdAt: { gte: new Date(input.periodStart), lte: new Date(input.periodEnd) },
          sale: { branchId },
        },
        select: { amount: true, type: true },
      }),
      tx.return.aggregate({
        where: {
          branchId,
          refundMethod: "CASH",
          status: "COMPLETED",
          createdAt: { gte: new Date(input.periodStart), lte: new Date(input.periodEnd) },
        },
        _sum: { total: true },
      }),
    ]);
    const expectedCash = calculateExpectedCash(payments, refunds._sum.total ?? 0);
    const difference = calculateCashDifference(expectedCash, input.countedCash);
    return tx.cashReconciliation.create({
      data: {
        branchId,
        userId: ctx.user.id,
        periodStart: new Date(input.periodStart),
        periodEnd: new Date(input.periodEnd),
        expectedCash,
        countedCash: input.countedCash,
        difference,
        note: input.note,
      },
    });
  });
  return created(record);
});
