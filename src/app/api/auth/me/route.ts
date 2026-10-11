import { ok, withAuth } from "@/lib/api";

export const GET = withAuth(null, async (_req, ctx) => {
  return ok({ user: ctx.user });
});
