import prisma from "@/lib/db";
import { expenseUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const PATCH = withAuth("expenses.update", async (req, ctx) => {
  const input = await parseJson(req, expenseUpdateSchema);
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  const existing = await prisma.expense.findFirst({
    where: { id: ctx.params.id, ...(branchId ? { branchId } : {}) },
  });
  if (!existing) throw new ApiError(404, "Expense not found");

  const expense = await prisma.expense.update({
    where: { id: ctx.params.id },
    data: {
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      ...(input.incurredAt !== undefined ? { incurredAt: new Date(input.incurredAt) } : {}),
    },
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Expense",
    entityId: expense.id,
    before: existing,
    after: expense,
    ...meta,
  });
  return ok(expense);
});

export const DELETE = withAuth("expenses.delete", async (req, ctx) => {
  try {
    const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
    const existing = await prisma.expense.findFirst({
      where: { id: ctx.params.id, ...(branchId ? { branchId } : {}) },
    });
    if (!existing) throw new ApiError(404, "Expense not found");
    await prisma.expense.delete({ where: { id: ctx.params.id } });
    const meta = requestMeta(req);
    await writeAuditLog({
      userId: ctx.user.id,
      userEmail: ctx.user.email,
      action: "DELETE",
      entity: "Expense",
      entityId: ctx.params.id,
      before: existing,
      ...meta,
    });
    return ok({ success: true });
  } catch (error) {
    return handleError(error);
  }
});
