import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import {
  ApiError,
  created,
  ok,
  parseJson,
  requestMeta,
  resolveBranchId,
  withAuth,
} from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { z } from "zod";

const sessionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("open"),
    branchId: z.string().optional().nullable(),
    openingCash: z.number().int().min(0),
    clientRequestId: z.string().uuid().optional(),
    note: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("close"),
    branchId: z.string().optional().nullable(),
    closingCash: z.number().int().min(0),
    clientRequestId: z.string().uuid().optional(),
    note: z.string().trim().max(500).optional().nullable(),
  }),
]);

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const openSession = await prisma.cashRegisterSession.findFirst({
    where: { ...(branchId ? { branchId } : {}), status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });
  const history = await prisma.cashRegisterSession.findMany({
    where: branchId ? { branchId } : {},
    orderBy: { openedAt: "desc" },
    take: 20,
  });
  return ok({ openSession, history });
});

export const POST = withAuth("cash.register.manage", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, sessionSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");

  if (input.action === "open") {
    const result = await prisma.$transaction(async (tx) => {
      if (input.clientRequestId) {
        const duplicate = await tx.cashRegisterSession.findUnique({
          where: { clientRequestId: input.clientRequestId },
        });
        if (duplicate) {
          if (duplicate.branchId !== branchId || duplicate.openedById !== ctx.user.id) {
            throw new ApiError(409, "This cash register request has already been used");
          }
          return { session: duplicate, duplicate: true };
        }
      }
      const openSession = await tx.cashRegisterSession.findFirst({
        where: { branchId, status: "OPEN" },
      });
      if (openSession) throw new ApiError(409, "The cash register is already open");
      const session = await tx.cashRegisterSession.create({
        data: {
          clientRequestId: input.clientRequestId,
          branchId,
          openedById: ctx.user.id,
          openingCash: input.openingCash,
          status: "OPEN",
          note: input.note,
        },
      });
      return { session, duplicate: false };
    });

    if (!result.duplicate) {
      await writeAuditLog({
        userId: ctx.user.id,
        userEmail: ctx.user.email,
        action: "CREATE",
        entity: "CashRegisterSession",
        entityId: result.session.id,
        after: { branchId, openingCash: input.openingCash },
        ...requestMeta(req),
      });
    }
    return created(result.session);
  }

  const result = await prisma.$transaction(async (tx) => {
    if (input.clientRequestId) {
      const duplicate = await tx.cashRegisterSession.findUnique({
        where: { clientRequestId: input.clientRequestId },
      });
      if (duplicate) return { session: duplicate, duplicate: true };
    }

    const openSession = await tx.cashRegisterSession.findFirst({
      where: { branchId, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
    if (!openSession) throw new ApiError(409, "The cash register is not open");

    const claimed = await tx.cashRegisterSession.updateMany({
      where: { id: openSession.id, status: "OPEN" },
      data: { status: "CLOSING" },
    });
    if (claimed.count !== 1) throw new ApiError(409, "The cash register changed while it was being closed");

    const [cashPayments, refunds, expenses, supplierCashPayments] = await Promise.all([
      tx.payment.aggregate({
        where: {
          method: "CASH",
          createdAt: { gte: openSession.openedAt },
          sale: { branchId },
          type: { in: ["SALE", "CREDIT_INITIAL", "CREDIT_COLLECTION"] },
        },
        _sum: { amount: true },
      }),
      tx.return.aggregate({
        where: {
          branchId,
          refundMethod: "CASH",
          status: "COMPLETED",
          createdAt: { gte: openSession.openedAt },
        },
        _sum: { total: true },
      }),
      tx.expense.aggregate({
        where: { branchId, incurredAt: { gte: openSession.openedAt } },
        _sum: { amount: true },
      }),
      tx.supplierPayment.aggregate({
        where: { branchId, method: "CASH", createdAt: { gte: openSession.openedAt } },
        _sum: { amount: true },
      }),
    ]);
    const expectedCash =
      openSession.openingCash +
      (cashPayments._sum.amount ?? 0) -
      (refunds._sum.total ?? 0) -
      (expenses._sum.amount ?? 0) -
      (supplierCashPayments._sum.amount ?? 0);
    const difference = input.closingCash - expectedCash;
    const session = await tx.cashRegisterSession.update({
      where: { id: openSession.id },
      data: {
        clientRequestId: input.clientRequestId,
        closingCash: input.closingCash,
        expectedCash,
        difference,
        status: "CLOSED",
        closedById: ctx.user.id,
        closedAt: new Date(),
        note: input.note ?? openSession.note,
      },
    });
    await tx.cashReconciliation.create({
      data: {
        branchId,
        userId: ctx.user.id,
        periodStart: openSession.openedAt,
        periodEnd: session.closedAt ?? new Date(),
        expectedCash,
        countedCash: input.closingCash,
        difference,
        note: input.note,
      },
    });
    return { session, duplicate: false };
  });

  if (!result.duplicate) {
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "UPDATE",
      entity: "CashRegisterSession",
      entityId: result.session.id,
      after: {
        branchId,
        expectedCash: result.session.expectedCash,
        countedCash: result.session.closingCash,
        difference: result.session.difference,
      },
      ...requestMeta(req),
    });
  }
  return ok(result.session);
});
