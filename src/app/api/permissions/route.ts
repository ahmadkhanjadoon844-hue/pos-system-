import prisma from "@/lib/db";
import { ok, withAuth } from "@/lib/api";

export const GET = withAuth("roles.view", async () => {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ module: "asc" }, { action: "asc" }],
  });
  return ok(permissions);
});
