import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { loginSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta } from "@/lib/api";
import { issueSession, setSessionCookie, toSessionUser, verifyPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { loginAttemptRestricted } from "@/lib/phase3";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await parseJson(req, loginSchema);
    const meta = requestMeta(req);
    const normalizedEmail = email.toLowerCase();
    const cutoff = new Date(Date.now() - 15 * 60 * 1000);
    const [emailAttempts, ipAttempts] = await Promise.all([
      prisma.loginAttempt.count({ where: { email: normalizedEmail, attemptedAt: { gte: cutoff } } }),
      meta.ip
        ? prisma.loginAttempt.count({ where: { ip: meta.ip, attemptedAt: { gte: cutoff } } })
        : Promise.resolve(0),
    ]);
    if (loginAttemptRestricted(emailAttempts, ipAttempts)) {
      throw new ApiError(429, "Too many login attempts. Try again later.");
    }
    await prisma.loginAttempt.create({
      data: { email: normalizedEmail, ip: meta.ip },
    });

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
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
    await prisma.loginAttempt.deleteMany({
      where: { OR: [{ email: normalizedEmail }, ...(meta.ip ? [{ ip: meta.ip }] : [])] },
    });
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
