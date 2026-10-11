import prisma from "@/lib/db";
import { purchaseUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("purchases.view", async (_req, ctx) => {
  try {
    const purchase = await prisma.purchase.findUnique({
      where: { id: ctx.params.id },
      include: {
        supplier: true,
        branch: true,
        user: { select: { id: true, name: true } },
        items: {
          include: {
            variant: {
              select: {
                id: true,
                name: true,
                sku: true,
                product: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
    if (!purchase) throw new ApiError(404, "Purchase not found");
    return ok(purchase);
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("purchases.update", async (req, ctx) => {
  const input = await parseJson(req, purchaseUpdateSchema);
  const existing = await prisma.purchase.findUnique({
    where: { id: ctx.params.id },
    include: { items: true },
  });
  if (!existing) throw new ApiError(404, "Purchase not found");
  if (existing.status === "RECEIVED") {
    throw new ApiError(409, "A received purchase cannot be modified");
  }

  const discount = input.discount ?? existing.discount;
  const tax = input.tax ?? existing.tax;
  const items = input.items ?? existing.items.map((i) => ({
    variantId: i.variantId,
    quantity: i.quantity,
    unitCost: i.unitCost,
  }));

  const lines = items.map((item) => ({
    ...item,
    lineTotal: Math.round(item.unitCost * item.quantity),
  }));
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const total = Math.max(0, subtotal - discount + tax);

  const purchase = await prisma.$transaction(async (tx) => {
    if (input.items) {
      await tx.purchaseItem.deleteMany({ where: { purchaseId: ctx.params.id } });
    }
    return tx.purchase.update({
      where: { id: ctx.params.id },
      data: {
        supplierId: input.supplierId,
        notes: input.notes,
        status: input.status,
        discount,
        tax,
        subtotal,
        total,
        ...(input.items
          ? {
              items: {
                create: lines.map((line) => ({
                  variantId: line.variantId,
                  quantity: line.quantity,
                  unitCost: line.unitCost,
                  lineTotal: line.lineTotal,
                })),
              },
            }
          : {}),
      },
      include: { items: true, supplier: true },
    });
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Purchase",
    entityId: purchase.id,
    before: { status: existing.status, total: existing.total },
    after: { status: purchase.status, total: purchase.total },
    ...meta,
  });

  return ok(purchase);
});

export const DELETE = withAuth("purchases.delete", async (req, ctx) => {
  const existing = await prisma.purchase.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Purchase not found");
  if (existing.status === "RECEIVED") {
    throw new ApiError(409, "A received purchase cannot be deleted");
  }
  await prisma.purchase.delete({ where: { id: ctx.params.id } });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "Purchase",
    entityId: ctx.params.id,
    before: { reference: existing.reference, total: existing.total },
    ...meta,
  });
  return ok({ success: true });
});
