import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { loginSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta } from "@/lib/api";
import { issueSession, setSessionCookie, toSessionUser, verifyPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await parseJson(req, loginSchema);

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    if (!user || !user.isActive) throw new ApiError(401, "Invalid email or password");

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) throw new ApiError(401, "Invalid email or password");

    const token = await issueSession(user);
    await setSessionCookie(token);

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const sessionUser = toSessionUser(user);
    const meta = requestMeta(req);
    await writeAuditLog({
      userId: user.id,
      userEmail: user.email,
      action: "LOGIN",
      entity: "User",
      entityId: user.id,
      ...meta,
    });

    return ok({
      user: {
        id: sessionUser.id,
        name: sessionUser.name,
        email: sessionUser.email,
        roleName: sessionUser.roleName,
        branchId: sessionUser.branchId,
        permissions: sessionUser.permissions,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
