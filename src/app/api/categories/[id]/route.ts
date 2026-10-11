import prisma from "@/lib/db";
import { categoryUpdateSchema } from "@/lib/validation";
import {
  ApiError,
  handleError,
  ok,
  parseJson,
  requestMeta,
  withAuth,
} from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("categories.view", async (_req, ctx) => {
  try {
    const category = await prisma.category.findUnique({
      where: { id: ctx.params.id },
      include: { _count: { select: { products: true } } },
    });
    if (!category) throw new ApiError(404, "Category not found");
    return ok(category);
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("categories.update", async (req, ctx) => {
  const input = await parseJson(req, categoryUpdateSchema);
  const existing = await prisma.category.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Category not found");
  const category = await prisma.category.update({ where: { id: ctx.params.id }, data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Category",
    entityId: category.id,
    before: existing,
    after: category,
    ...meta,
  });
  return ok(category);
});

export const DELETE = withAuth("categories.delete", async (req, ctx) => {
  const existing = await prisma.category.findUnique({
    where: { id: ctx.params.id },
    include: { _count: { select: { products: true } } },
  });
  if (!existing) throw new ApiError(404, "Category not found");
  if (existing._count.products > 0) {
    throw new ApiError(409, "Cannot delete a category that still has products");
  }
  await prisma.category.delete({ where: { id: ctx.params.id } });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "Category",
    entityId: ctx.params.id,
    before: existing,
    ...meta,
  });
  return ok({ success: true });
});
