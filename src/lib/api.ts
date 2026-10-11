import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";
import { getSessionUser } from "./auth";
import { hasPermission } from "./rbac";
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
  schema: ZodType<T, ZodTypeDef, unknown>,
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
 * Branch scoping: privileged users may target any branch; others are pinned to
 * their own branch. Prevents cross-branch access (IDOR) for scoped roles.
 */
export function resolveBranchId(
  user: SessionUser,
  requested: string | null | undefined,
  globalPermission = "branches.update",
): string | null {
  const canCrossBranch = hasPermission(user.permissions, globalPermission);
  if (canCrossBranch && requested) return requested;
  if (user.branchId) return user.branchId;
  if (canCrossBranch) return requested ?? null;
  return null;
}
