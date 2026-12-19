import prisma from "@/lib/db";
import { ApiError, ok, resolveBranchId, withAuth } from "@/lib/api";

export const GET = withAuth("returns.view", async (req, ctx) => {
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"), "branches.update");
  const record = await prisma.return.findFirst({
    where: { id: ctx.params.id, ...(branchId ? { branchId } : {}) },
    include: {
      sale: {
        select: {
          id: true,
          reference: true,
          customer: { select: { name: true, phone: true } },
        },
      },
      branch: { select: { name: true, address: true, phone: true, logoUrl: true } },
      user: { select: { name: true } },
      items: {
        include: {
          saleItem: { select: { name: true, sku: true } },
          variant: {
            select: {
              sku: true,
              product: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  if (!record) throw new ApiError(404, "Return not found");
  return ok(record);
});
