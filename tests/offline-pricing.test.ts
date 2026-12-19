import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createOfflinePriceToken,
  isValidOfflineSaleTimestamp,
  OFFLINE_PRICE_TOKEN_LIFETIME_MS,
  verifyOfflinePriceToken,
} from "@/lib/offline-pricing";

const originalSecret = process.env.JWT_SECRET;

beforeEach(() => {
  process.env.JWT_SECRET = "test-offline-price-secret";
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

describe("offline price snapshots", () => {
  it("accepts checkout timestamps only inside the token lifetime and clock-skew window", () => {
    const now = Date.parse("2025-01-30T12:00:00.000Z");
    expect(isValidOfflineSaleTimestamp("2025-01-01T12:00:00.000Z", now)).toBe(true);
    expect(isValidOfflineSaleTimestamp(new Date(now + 5 * 60 * 1000).toISOString(), now)).toBe(true);
    expect(isValidOfflineSaleTimestamp(new Date(now + 5 * 60 * 1000 + 1).toISOString(), now)).toBe(false);
    expect(isValidOfflineSaleTimestamp(
      new Date(now - OFFLINE_PRICE_TOKEN_LIFETIME_MS - 1).toISOString(),
      now,
    )).toBe(false);
    expect(isValidOfflineSaleTimestamp("not-a-date", now)).toBe(false);
  });

  it("verifies a signed price snapshot", () => {
    const token = createOfflinePriceToken({
      variantId: "variant-1",
      branchId: "branch-1",
      userId: "user-1",
      unitPrice: 1299,
      unitCost: 800,
      taxRate: 8.25,
    });

    expect(verifyOfflinePriceToken(token)).toMatchObject({
      variantId: "variant-1",
      branchId: "branch-1",
      userId: "user-1",
      unitPrice: 1299,
      unitCost: 800,
      taxRate: 8.25,
    });
  });

  it("rejects modified or malformed tokens", () => {
    const token = createOfflinePriceToken({
      variantId: "variant-1",
      branchId: "branch-1",
      userId: "user-1",
      unitPrice: 1299,
      unitCost: 800,
      taxRate: 0,
    });
    const [payload, signature] = token.split(".");
    const modifiedPayload = `${payload.slice(0, -1)}${payload.endsWith("a") ? "b" : "a"}`;

    expect(verifyOfflinePriceToken(`${modifiedPayload}.${signature}`)).toBeNull();
    expect(verifyOfflinePriceToken("not-a-token")).toBeNull();
  });

  it("continues to accept signed offline tokens created before cost snapshots", () => {
    const token = createOfflinePriceToken({
      variantId: "variant-1",
      branchId: "branch-1",
      userId: "user-1",
      unitPrice: 1299,
      taxRate: 0,
    });

    expect(verifyOfflinePriceToken(token)).toMatchObject({
      variantId: "variant-1",
      unitPrice: 1299,
    });
    expect(verifyOfflinePriceToken(token)?.unitCost).toBeUndefined();
  });
});
