import type { NextRequest } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";
import { handleError, ok, requestMeta } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    await clearSessionCookie();
    if (user) {
      const meta = requestMeta(req);
      await writeAuditLog({
        userId: user.id,
        userEmail: user.email,
        action: "LOGOUT",
        entity: "User",
        entityId: user.id,
        ...meta,
      });
    }
    return ok({ success: true });
  } catch (error) {
    return handleError(error);
  }
}
