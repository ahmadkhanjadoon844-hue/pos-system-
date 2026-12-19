import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { getPagination, ok, paginated, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("audit.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const entity = sp.get("entity");
  const action = sp.get("action");
  const userId = sp.get("userId");
  const from = sp.get("from");
  const to = sp.get("to");
  const q = sp.get("q")?.trim();
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"));

  const where = {
    ...(branchId ? { user: { is: { branchId } } } : {}),
    ...(entity ? { entity } : {}),
    ...(action ? { action } : {}),
    ...(userId ? { userId } : {}),
    ...(q ? { OR: [{ entityId: { contains: q } }, { userEmail: { contains: q } }] } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return ok(paginated(data, total, page, pageSize));
});
