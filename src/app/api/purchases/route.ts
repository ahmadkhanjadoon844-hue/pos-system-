import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { purchaseCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { generateReference } from "@/lib/sequence";
import { writeAuditLog } from "@/lib/audit";

function computeTotals(
  items: { variantId: string; quantity: number; unitCost: number }[],
  discount: number,
  tax: number,
) {
  const lines = items.map((item) => ({
    ...item,
    lineTotal: Math.round(item.unitCost * item.quantity),
  }));
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const total = Math.max(0, subtotal - discount + tax);
  return { lines, subtotal, total };
}

export const GET = withAuth("purchases.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const status = sp.get("status");
  const supplierId = sp.get("supplierId");
  const from = sp.get("from");
  const to = sp.get("to");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(status ? { status } : {}),
    ...(supplierId ? { supplierId } : {}),
    ...(q ? { OR: [{ reference: { contains: q } }, { supplier: { name: { contains: q } } }] } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.purchase.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        supplier: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.purchase.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("purchases.create", async (req, ctx) => {
  const input = await parseJson(req, purchaseCreateSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");

  const variantIds = input.items.map((item) => item.variantId);
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: { id: true },
  });
  if (variants.length !== new Set(variantIds).size) {
    throw new ApiError(400, "One or more selected variants do not exist");
  }

  const { lines, subtotal, total } = computeTotals(input.items, input.discount, input.tax);
  const reference = await generateReference("PO", "purchase");

  const purchase = await prisma.purchase.create({
    data: {
      reference,
      supplierId: input.supplierId,
      branchId,
      userId: ctx.user.id,
      status: input.status,
      notes: input.notes,
      discount: input.discount,
      tax: input.tax,
      subtotal,
      total,
      items: {
        create: lines.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          unitCost: line.unitCost,
          lineTotal: line.lineTotal,
        })),
      },
    },
    include: { items: true, supplier: true, branch: true },
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Purchase",
    entityId: purchase.id,
    after: { reference: purchase.reference, total: purchase.total, status: purchase.status },
    ...meta,
  });

  return created(purchase);
});
