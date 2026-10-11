import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { branchCreateSchema } from "@/lib/validation";
import {
  created,
  getPagination,
  ok,
  paginated,
  parseJson,
  requestMeta,
  withAuth,
} from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export const GET = withAuth("branches.view", async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  if (sp.get("all") === "1") {
    return ok(await prisma.branch.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }));
  }
  const { page, pageSize, skip, take } = getPagination(sp);
  const [data, total] = await Promise.all([
    prisma.branch.findMany({ orderBy: { name: "asc" }, skip, take }),
    prisma.branch.count(),
  ]);
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("branches.create", async (req, ctx) => {
  const input = await parseJson(req, branchCreateSchema);
  const branch = await prisma.branch.create({ data: input });
  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Branch",
    entityId: branch.id,
    after: branch,
    ...meta,
  });
  return created(branch);
});
