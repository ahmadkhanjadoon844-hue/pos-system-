import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { expenseCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("expenses.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const category = sp.get("category");
  const from = sp.get("from");
  const to = sp.get("to");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(category ? { category } : {}),
    ...(from || to
      ? {
          incurredAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      orderBy: { incurredAt: "desc" },
      skip,
      take,
      include: {
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
      },
    }),
    prisma.expense.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("expenses.create", async (req, ctx) => {
  const input = await parseJson(req, expenseCreateSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");

  const expense = await prisma.expense.create({
    data: {
      branchId,
      userId: ctx.user.id,
      category: input.category,
      amount: input.amount,
      note: input.note,
      incurredAt: input.incurredAt ? new Date(input.incurredAt) : new Date(),
    },
    include: { branch: { select: { id: true, name: true } } },
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Expense",
    entityId: expense.id,
    after: expense,
    ...meta,
  });

  return created(expense);
});
