import { createHmac, timingSafeEqual } from "node:crypto";

interface OfflinePriceSnapshot {
  variantId: string;
  branchId: string;
  userId: string;
  unitPrice: number;
  unitCost?: number;
  taxRate: number;
  expiresAt: number;
}

export const OFFLINE_PRICE_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_OFFLINE_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function isValidOfflineSaleTimestamp(value: string, now = Date.now()): boolean {
  const timestamp = Date.parse(value);
  return (
    Number.isFinite(timestamp) &&
    timestamp >= now - OFFLINE_PRICE_TOKEN_LIFETIME_MS &&
    timestamp <= now + MAX_OFFLINE_CLOCK_SKEW_MS
  );
}

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET environment variable is not set");
  return value;
}

function signature(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createOfflinePriceToken(
  input: Omit<OfflinePriceSnapshot, "expiresAt">,
): string {
  const payload = Buffer.from(
    JSON.stringify({ ...input, expiresAt: Date.now() + OFFLINE_PRICE_TOKEN_LIFETIME_MS }),
  ).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function verifyOfflinePriceToken(token: string): OfflinePriceSnapshot | null {
  const [payload, suppliedSignature, ...extra] = token.split(".");
  if (!payload || !suppliedSignature || extra.length > 0) return null;

  const expectedSignature = signature(payload);
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OfflinePriceSnapshot;
    if (
      typeof parsed.variantId !== "string" ||
      typeof parsed.branchId !== "string" ||
      typeof parsed.userId !== "string" ||
      !Number.isSafeInteger(parsed.unitPrice) ||
      (parsed.unitCost !== undefined && !Number.isSafeInteger(parsed.unitCost)) ||
      !Number.isFinite(parsed.taxRate) ||
      !Number.isFinite(parsed.expiresAt) ||
      parsed.expiresAt <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
