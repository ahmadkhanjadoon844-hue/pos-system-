import prisma from "@/lib/db";
import { customerUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("customers.view", async (_req, ctx) => {
  try {
    const customer = await prisma.customer.findUnique({
      where: { id: ctx.params.id },
      include: {
        sales: {
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            reference: true,
            total: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });
    if (!customer) throw new ApiError(404, "Customer not found");
    return ok(customer);
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("customers.update", async (req, ctx) => {
  const input = await parseJson(req, customerUpdateSchema);
  const existing = await prisma.customer.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Customer not found");
  const customer = await prisma.customer.update({ where: { id: ctx.params.id }, data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Customer",
    entityId: customer.id,
    before: existing,
    after: customer,
    ...meta,
  });
  return ok(customer);
});

export const DELETE = withAuth("customers.delete", async (req, ctx) => {
  const existing = await prisma.customer.findUnique({
    where: { id: ctx.params.id },
    include: { _count: { select: { sales: true } } },
  });
  if (!existing) throw new ApiError(404, "Customer not found");
  if (existing._count.sales > 0) {
    throw new ApiError(409, "Cannot delete a customer with sales history");
  }
  await prisma.customer.delete({ where: { id: ctx.params.id } });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "Customer",
    entityId: ctx.params.id,
    before: existing,
    ...meta,
  });
  return ok({ success: true });
});
