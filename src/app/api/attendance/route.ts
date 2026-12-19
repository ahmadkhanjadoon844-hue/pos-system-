import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, created, getPagination, ok, paginated, parseJson, resolveBranchId, withAuth } from "@/lib/api";
import { z } from "zod";

const attendanceSchema = z.object({
  branchId: z.string().optional().nullable(),
  userId: z.string().optional().nullable(),
  action: z.enum(["CLOCK_IN", "CLOCK_OUT"]),
  note: z.string().trim().max(500).optional().nullable(),
});

export const GET = withAuth("attendance.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const userId = sp.get("userId");
  const where = {
    ...(branchId ? { branchId } : {}),
    ...(userId
      ? ctx.user.permissions.includes("attendance.manage") || ctx.user.permissions.includes("branches.update")
        ? { userId }
        : { userId: ctx.user.id }
      : ctx.user.permissions.includes("attendance.manage") || ctx.user.permissions.includes("branches.update")
        ? {}
        : { userId: ctx.user.id }),
  };
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.attendance.findMany({ where, orderBy: { clockIn: "desc" }, skip, take }),
    prisma.attendance.count({ where }),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("attendance.manage", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, attendanceSchema);
  const branchId = resolveBranchId(ctx.user, input.branchId, "branches.update");
  if (!branchId) throw new ApiError(400, "A branch is required");
  const targetUserId = input.userId ?? ctx.user.id;
  if (targetUserId !== ctx.user.id && !ctx.user.permissions.includes("branches.update")) {
    throw new ApiError(403, "You cannot manage attendance for another employee");
  }

  const openSession = await prisma.attendance.findFirst({
    where: { userId: targetUserId, branchId, clockOut: null },
    orderBy: { clockIn: "desc" },
  });
  if (input.action === "CLOCK_IN") {
    if (openSession) throw new ApiError(409, "Employee is already clocked in");
    const record = await prisma.attendance.create({
      data: { userId: targetUserId, branchId, clockIn: new Date(), note: input.note },
    });
    return created(record);
  }
  if (!openSession) throw new ApiError(409, "No open attendance session found");
  const record = await prisma.attendance.update({
    where: { id: openSession.id },
    data: { clockOut: new Date(), note: input.note ?? openSession.note },
  });
  return ok(record);
});
