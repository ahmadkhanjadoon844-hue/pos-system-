import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, ok, parseJson, requestMeta, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { z } from "zod";

const activeBranchSchema = z.object({
  branchId: z.string().min(1, "Branch is required"),
});

export const PATCH = withAuth(null, async (req: NextRequest, ctx) => {
  const input = await parseJson(req, activeBranchSchema);
  const branch = await prisma.branch.findUnique({
    where: { id: input.branchId },
    select: { id: true, name: true, isActive: true },
  });
  if (!branch || !branch.isActive) throw new ApiError(404, "Active branch not found");

  const canSwitchBranches = ctx.user.permissions.includes("branches.update");
  if (!canSwitchBranches && ctx.user.branchId !== branch.id) {
    throw new ApiError(403, "You can only use your assigned branch");
  }

  await prisma.user.update({
    where: { id: ctx.user.id },
    data: { activeBranchId: branch.id },
  });
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "ActiveBranch",
    entityId: branch.id,
    after: { branchName: branch.name },
    ...requestMeta(req),
  });
  return ok({ branch });
});
