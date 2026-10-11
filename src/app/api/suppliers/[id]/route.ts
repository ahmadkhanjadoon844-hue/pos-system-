import prisma from "@/lib/db";
import { supplierUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("suppliers.view", async (_req, ctx) => {
  try {
    const supplier = await prisma.supplier.findUnique({
      where: { id: ctx.params.id },
      include: { _count: { select: { purchases: true } } },
    });
    if (!supplier) throw new ApiError(404, "Supplier not found");
    return ok(supplier);
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("suppliers.update", async (req, ctx) => {
  const input = await parseJson(req, supplierUpdateSchema);
  const existing = await prisma.supplier.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Supplier not found");
  const supplier = await prisma.supplier.update({ where: { id: ctx.params.id }, data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Supplier",
    entityId: supplier.id,
    before: existing,
    after: supplier,
    ...meta,
  });
  return ok(supplier);
});

export const DELETE = withAuth("suppliers.delete", async (req, ctx) => {
  const existing = await prisma.supplier.findUnique({
    where: { id: ctx.params.id },
    include: { _count: { select: { purchases: true } } },
  });
  if (!existing) throw new ApiError(404, "Supplier not found");
  if (existing._count.purchases > 0) {
    throw new ApiError(409, "Cannot delete a supplier that has purchase records");
  }
  await prisma.supplier.delete({ where: { id: ctx.params.id } });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "Supplier",
    entityId: ctx.params.id,
    before: existing,
    ...meta,
  });
  return ok({ success: true });
});
