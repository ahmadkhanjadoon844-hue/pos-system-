import prisma from "@/lib/db";
import { taxRateUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const PATCH = withAuth("products.update", async (req, ctx) => {
  const input = await parseJson(req, taxRateUpdateSchema);
  const existing = await prisma.taxRate.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Tax rate not found");

  const taxRate = await prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.taxRate.updateMany({ where: { id: { not: ctx.params.id } }, data: { isDefault: false } });
    }
    return tx.taxRate.update({ where: { id: ctx.params.id }, data: input });
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "TaxRate",
    entityId: taxRate.id,
    before: existing,
    after: taxRate,
    ...meta,
  });
  return ok(taxRate);
});

export const DELETE = withAuth("products.delete", async (req, ctx) => {
  try {
    const existing = await prisma.taxRate.findUnique({
      where: { id: ctx.params.id },
      include: { _count: { select: { products: true } } },
    });
    if (!existing) throw new ApiError(404, "Tax rate not found");
    if (existing._count.products > 0) {
      throw new ApiError(409, "Cannot delete a tax rate that is assigned to products");
    }
    await prisma.taxRate.delete({ where: { id: ctx.params.id } });
    const meta = requestMeta(req);
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "DELETE",
      entity: "TaxRate",
      entityId: ctx.params.id,
      before: existing,
      ...meta,
    });
    return ok({ success: true });
  } catch (error) {
    return handleError(error);
  }
});
