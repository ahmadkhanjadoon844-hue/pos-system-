import type { Prisma, PrismaClient } from "@prisma/client";
import prisma from "./db";

type AuditClient = Pick<PrismaClient, "auditLog"> | Prisma.TransactionClient;

export interface AuditInput {
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

function serialize(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

/** Persist an audit log entry. Never throws — auditing must not break requests. */
export async function writeAuditLog(input: AuditInput, client: AuditClient = prisma): Promise<void> {
  try {
    await client.auditLog.create({
      data: {
        userId: input.userId ?? null,
        userEmail: input.userEmail ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        before: serialize(input.before),
        after: serialize(input.after),
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch (error) {
    console.error("Failed to write audit log", error);
  }
}
