import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, getPagination, ok, paginated, parseJson, resolveBranchId, withAuth } from "@/lib/api";
import { z } from "zod";

const shiftSchema = z.object({
  branchId: z.string().optional().nullable(),
  userId: z.string().min(1),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  status: z.enum(["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED"]).default("SCHEDULED"),
  note: z.string().trim().max(500).optional().nullable(),
}).refine((input) => new Date(input.endsAt) > new Date(input.startsAt), "Shift end must be after shift start");

export const GET = withAuth("shifts.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const userId = sp.get("userId");
  const where = {
    ...(branchId ? { branchId } : {}),
    ...(userId
      ? ctx.user.permissions.includes("shifts.manage") || ctx.user.permissions.includes("branches.update")
        ? { userId }
        : { userId: ctx.user.id }
      : ctx.user.permissions.includes("shifts.manage") || ctx.user.permissions.includes("branches.update")
        ? {}
        : { userId: ctx.user.id }),
  };
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.shift.findMany({ where, orderBy: { startsAt: "asc" }, skip, take }),
    prisma.shift.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("shifts.manage", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, shiftSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");
  const employee = await prisma.user.findFirst({
    where: { id: input.userId, ...(branchId ? { branchId } : {}) },
  });
  if (!employee) throw new ApiError(404, "Employee not found in the selected branch");
  const overlapping = await prisma.shift.findFirst({
    where: {
      userId: input.userId,
      branchId,
      status: { not: "CANCELLED" },
      startsAt: { lt: new Date(input.endsAt) },
      endsAt: { gt: new Date(input.startsAt) },
    },
  });
  if (overlapping) throw new ApiError(409, "Employee already has an overlapping shift");
  const shift = await prisma.shift.create({
    data: {
      branchId,
      userId: input.userId,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      status: input.status,
      note: input.note,
    },
  });
  return created(shift);
});
