import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, getPagination, ok, resolveBranchId, withAuth } from "@/lib/api";
import { ORDERABLE_SALE_STATUS, ORDER_STATUSES } from "@/lib/constants";
import { parseRange } from "@/lib/reports";
import { normalizeOrderStatus } from "@/lib/orders";

export const GET = withAuth("orders.view", async (req: NextRequest, ctx) => {
  const params = req.nextUrl.searchParams;
  const query = params.get("q")?.trim();
  const requestedStatus = params.get("status");
  if (requestedStatus && !ORDER_STATUSES.includes(requestedStatus as (typeof ORDER_STATUSES)[number])) {
    throw new ApiError(400, "Invalid order status filter");
  }
  const status = requestedStatus || null;
  const range = params.has("from") || params.has("to") ? parseRange(params, 30) : null;
  const branchId = resolveBranchId(ctx.user, params.get("branchId"));
  const where = {
    status: { in: [...ORDERABLE_SALE_STATUS] },
    ...(branchId ? { branchId } : {}),
    ...(status
      ? status === "COMPLETED"
        ? { OR: [{ fulfillmentStatus: status }, { fulfillmentStatus: null }] }
        : { fulfillmentStatus: status }
      : { fulfillmentStatus: { not: null } }),
    ...(query
      ? {
          AND: [{
            OR: [
              { reference: { contains: query } },
              { customer: { is: { name: { contains: query } } } },
              { customer: { is: { phone: { contains: query } } } },
            ],
          }],
        }
      : {}),
    ...(range ? { createdAt: { gte: range.from, lte: range.to } } : {}),
  };
  const { page, pageSize, skip, take } = getPagination(params);
  const [orders, total] = await Promise.all([
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        _count: { select: { items: true, orderStatusHistory: true } },
      },
    }),
    prisma.sale.count({ where }),
  ]);
  return ok({
    data: orders.map((order) => ({
      ...order,
      fulfillmentStatus: normalizeOrderStatus(order.fulfillmentStatus),
    })),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});
