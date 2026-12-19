import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSessionUser } from "./auth";
import { hasPermission } from "./rbac";
import prisma from "./db";
import { subscriptionRestricted } from "./subscription";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./constants";
import type { SessionUser } from "@/types";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function created<T>(data: T): NextResponse {
  return NextResponse.json(data, { status: 201 });
}

export function handleError(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message, details: error.details },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: error.flatten() },
      { status: 400 },
    );
  }
  // Unique constraint / foreign key violations from Prisma.
  const code = (error as { code?: string })?.code;
  if (code === "P2002") {
    const target = (error as { meta?: { target?: string[] } }).meta?.target;
    return NextResponse.json(
      { error: `A record with this ${target?.join(", ") ?? "value"} already exists` },
      { status: 409 },
    );
  }
  if (code === "P2003") {
    return NextResponse.json({ error: "Related record not found" }, { status: 409 });
  }
  if (code === "P2025") {
    return NextResponse.json({ error: "Record not found" }, { status: 404 });
  }
  console.error("Unhandled API error:", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export interface RequestContext {
  user: SessionUser;
  params: Record<string, string>;
}

type Handler = (req: NextRequest, ctx: RequestContext) => Promise<NextResponse>;

/**
 * Wrap a route handler with authentication and optional permission enforcement.
 * Next.js passes dynamic params as a Promise in v15, so we resolve them here.
 */
export function withAuth(permission: string | string[] | null, handler: Handler) {
  return async function route(req: NextRequest, routeCtx: unknown): Promise<NextResponse> {
    try {
      const user = await getSessionUser();
      if (!user) throw new ApiError(401, "Authentication required");
      if (!hasPermission(user.permissions, permission)) {
        throw new ApiError(403, "You do not have permission to perform this action");
      }
      const path = req.nextUrl.pathname;
      if (
        path !== "/api/auth/me" &&
        path !== "/api/subscription" &&
        path !== "/api/backups"
      ) {
        let subscription = await prisma.subscription.findFirst({
          orderBy: { createdAt: "asc" },
          select: { id: true, status: true, trialEndsAt: true, expiresAt: true },
        });
        if (!subscription) {
          subscription = await prisma.subscription.create({
            data: {
              businessName: "My POS Business",
              plan: "TRIAL",
              status: "TRIAL",
              trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            },
            select: { id: true, status: true, trialEndsAt: true, expiresAt: true },
          });
        }
        const expiry = subscription?.status === "TRIAL"
          ? subscription.trialEndsAt
          : subscription?.expiresAt ?? null;
        if (subscription && subscriptionRestricted(subscription.status, expiry)) {
          throw new ApiError(402, "This POS subscription is expired or suspended");
        }
      }
      const ctx = routeCtx as { params?: Promise<Record<string, string>> } | undefined;
      const params = ctx?.params ? await ctx.params : {};
      return await handler(req, { user, params: params ?? {} });
    } catch (error) {
      return handleError(error);
    }
  };
}

/** Parse and validate a JSON request body. */
export async function parseJson<T>(
  req: NextRequest,
  schema: ZodType<T>,
): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "Invalid JSON body");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, "Validation failed", result.error.flatten());
  }
  return result.data;
}

export function getPagination(searchParams: URLSearchParams): {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
} {
  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
  const requested = Number(searchParams.get("pageSize") ?? DEFAULT_PAGE_SIZE) || DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(Math.max(1, requested), MAX_PAGE_SIZE);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paginated<T>(data: T[], total: number, page: number, pageSize: number) {
  return {
    data,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Extract client IP and user agent for audit records. */
export function requestMeta(req: NextRequest): { ip: string | null; userAgent: string | null } {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0].trim() : null;
  return { ip, userAgent: req.headers.get("user-agent") };
}

/**
 * Branch scoping: users without global branch access are limited to their
 * assignment, even if a stale active-branch value remains on the user.
 */
export function resolveBranchId(
  user: SessionUser,
  requested: string | null | undefined,
  globalPermission = "branches.update",
): string | null {
  const canCrossBranch = hasPermission(user.permissions, globalPermission);
  if (canCrossBranch) return requested ?? user.activeBranchId ?? user.branchId ?? null;
  if (user.branchId) {
    if (requested && requested !== user.branchId) {
      throw new ApiError(403, "Requested branch is outside your allowed scope");
    }
    return user.branchId;
  }
  throw new ApiError(403, "Your user must be assigned to a branch to access this resource");
}
