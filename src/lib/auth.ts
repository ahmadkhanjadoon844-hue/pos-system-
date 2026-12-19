import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { Prisma } from "@prisma/client";
import prisma from "./db";
import { SESSION_COOKIE } from "./constants";
import { signSession, verifySession } from "./jwt";
import type { SessionUser } from "@/types";

const BCRYPT_ROUNDS = 10;

export type UserWithRole = Prisma.UserGetPayload<{
  include: {
    role: { include: { permissions: { include: { permission: true } } } };
  };
}>;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function toSessionUser(user: UserWithRole): SessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roleId: user.roleId,
    roleName: user.role.name,
    branchId: user.branchId,
    activeBranchId: user.activeBranchId,
    permissions: user.role.permissions.map((rp) => rp.permission.key),
  };
}

export async function issueSession(user: {
  id: string;
  email: string;
  role: { name: string };
}): Promise<string> {
  return signSession({ sub: user.id, email: user.email, role: user.role.name });
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/** Resolve the current authenticated user from the session cookie. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = await verifySession(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
    },
  });

  if (!user || !user.isActive) return null;
  return toSessionUser(user);
}
