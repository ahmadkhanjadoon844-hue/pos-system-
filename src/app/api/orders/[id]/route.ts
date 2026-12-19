import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, handleError, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { ORDERABLE_SALE_STATUS } from "@/lib/constants";
import { normalizeOrderStatus } from "@/lib/orders";
import { orderStatusUpdateSchema } from "@/lib/validation";

export const GET = withAuth("orders.view", async (req: NextRequest, ctx) => {
  try {
    const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
    const order = await prisma.sale.findFirst({
      where: {
        id: ctx.params.id,
        status: { in: [...ORDERABLE_SALE_STATUS] },
        ...(branchId ? { branchId } : {}),
      },
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true, address: true } },
        branch: { select: { id: true, name: true, address: true, phone: true, logoUrl: true } },
        user: { select: { id: true, name: true } },
        items: { orderBy: { id: "asc" } },
        payments: { orderBy: { createdAt: "asc" } },
        orderStatusHistory: {
          orderBy: { createdAt: "desc" },
          include: { user: { select: { id: true, name: true } } },
        },
        _count: { select: { returns: true } },
      },
    });
    if (!order) throw new ApiError(404, "Order not found");
    return ok({
      ...order,
      fulfillmentStatus: normalizeOrderStatus(order.fulfillmentStatus),
    });
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("orders.update", async (req, ctx) => {
  const input = await parseJson(req, orderStatusUpdateSchema);
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.sale.findFirst({
      where: {
        id: ctx.params.id,
        status: { in: [...ORDERABLE_SALE_STATUS] },
        ...(branchId ? { branchId } : {}),
      },
      select: { id: true, reference: true, fulfillmentStatus: true, branchId: true },
    });
    if (!order) throw new ApiError(404, "Order not found");
    const previousStatus = normalizeOrderStatus(order.fulfillmentStatus);
    if (previousStatus === input.status) return { order, previousStatus, changed: false };

    const updated = await tx.sale.updateMany({
      where: { id: order.id, fulfillmentStatus: order.fulfillmentStatus },
      data: { fulfillmentStatus: input.status },
    });
    if (updated.count !== 1) throw new ApiError(409, "Order status changed; refresh and try again");

    await tx.orderStatusHistory.create({
      data: {
        saleId: order.id,
        fromStatus: previousStatus,
        toStatus: input.status,
        userId: ctx.user.id,
      },
    });
    return { order, previousStatus, changed: true };
  });

  if (result.changed) {
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "UPDATE",
      entity: "Order",
      entityId: result.order.id,
      before: { status: result.previousStatus },
      after: { reference: result.order.reference, status: input.status },
      ...requestMeta(req),
    });
  }
  return ok({ id: result.order.id, reference: result.order.reference, fulfillmentStatus: input.status });
});
