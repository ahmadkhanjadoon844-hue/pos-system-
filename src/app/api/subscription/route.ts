import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ApiError, ok, parseJson, withAuth } from "@/lib/api";
import { z } from "zod";
import { subscriptionRestricted } from "@/lib/subscription";

const subscriptionSchema = z.object({
  businessName: z.string().trim().min(1).max(160),
  plan: z.enum(["TRIAL", "STARTER", "PRO", "ENTERPRISE"]).default("TRIAL"),
  status: z.enum(["TRIAL", "ACTIVE", "SUSPENDED", "EXPIRED"]).default("TRIAL"),
  trialEndsAt: z.string().datetime({ offset: true }).optional().nullable(),
  expiresAt: z.string().datetime({ offset: true }).optional().nullable(),
  licenseKey: z.string().trim().max(200).optional().nullable(),
}).refine(
  (input) => input.status !== "TRIAL" || Boolean(input.trialEndsAt),
  { message: "Trial subscriptions must have an expiry date", path: ["trialEndsAt"] },
);

export const GET = withAuth("subscription.manage", async (_req, ctx) => {
  let subscription = await prisma.subscription.findFirst({ orderBy: { createdAt: "asc" } });
  if (!subscription) {
    subscription = await prisma.subscription.create({
      data: {
        businessName: "My POS Business",
        plan: "TRIAL",
        status: "TRIAL",
        trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
  }
  const expiresAt = subscription.status === "TRIAL"
    ? subscription.trialEndsAt
    : subscription.expiresAt;
  const expired = subscriptionRestricted(subscription.status, expiresAt);
  return ok({
    ...subscription,
    expired,
    restricted: expired,
  });
});

export const PUT = withAuth("subscription.manage", async (req: NextRequest, ctx) => {
  const input = await parseJson(req, subscriptionSchema);
  const existing = await prisma.subscription.findFirst({ orderBy: { createdAt: "asc" } });
  if (existing) {
    return ok(await prisma.subscription.update({
      where: { id: existing.id },
      data: {
        businessName: input.businessName,
        plan: input.plan,
        status: input.status,
        trialEndsAt: input.trialEndsAt ? new Date(input.trialEndsAt) : null,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        licenseKey: input.licenseKey,
      },
    }));
  }
  return ok(await prisma.subscription.create({
    data: {
      businessName: input.businessName,
      plan: input.plan,
      status: input.status,
      trialEndsAt: input.trialEndsAt ? new Date(input.trialEndsAt) : null,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      licenseKey: input.licenseKey,
    },
  }));
});
