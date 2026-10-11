import prisma from "@/lib/db";
import { branchUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("branches.view", async (_req, ctx) => {
  const branch = await prisma.branch.findUnique({ where: { id: ctx.params.id } });
  if (!branch) throw new ApiError(404, "Branch not found");
  return ok(branch);
});

export const PATCH = withAuth("branches.update", async (req, ctx) => {
  const input = await parseJson(req, branchUpdateSchema);
  const existing = await prisma.branch.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Branch not found");
  const branch = await prisma.branch.update({ where: { id: ctx.params.id }, data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Branch",
    entityId: branch.id,
    before: existing,
    after: branch,
    ...meta,
  });
  return ok(branch);
});

export const DELETE = withAuth("branches.delete", async (req, ctx) => {
  const existing = await prisma.branch.findUnique({
    where: { id: ctx.params.id },
    include: { _count: { select: { sales: true, users: true } } },
  });
  if (!existing) throw new ApiError(404, "Branch not found");
  if (existing._count.sales > 0 || existing._count.users > 0) {
    throw new ApiError(409, "Cannot delete a branch with existing sales or users");
  }
  await prisma.branch.delete({ where: { id: ctx.params.id } });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "Branch",
    entityId: ctx.params.id,
    before: existing,
    ...meta,
  });
  return ok({ success: true });
});
