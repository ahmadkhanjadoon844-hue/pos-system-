import { describe, expect, it } from "vitest";
import { formatCents, fromCents, toCents } from "@/lib/money";
import { businessSettingsSchema, exchangeCreateSchema, loginSchema, productCreateSchema, saleCreateSchema } from "@/lib/validation";

describe("money", () => {
  it("converts decimal amounts to integer cents", () => {
    expect(toCents("12.34")).toBe(1234);
    expect(toCents("0.05")).toBe(5);
    expect(toCents(19.99)).toBe(1999);
    expect(toCents("1000")).toBe(100000);
  });

  it("rejects invalid amounts", () => {
    expect(() => toCents("abc")).toThrow();
    expect(() => toCents("1.2.3")).toThrow();
  });

  it("round-trips cents", () => {
    expect(fromCents(1234)).toBe(12.34);
  });

  it("formats cents as currency", () => {
    expect(formatCents(1234)).toContain("12.34");
  });
});

describe("loginSchema", () => {
  it("accepts a valid login", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "secret" }).success).toBe(true);
  });

  describe("businessSettingsSchema", () => {
    it("accepts business details and a locally uploaded logo path", () => {
      expect(businessSettingsSchema.safeParse({
        name: "Corner Shop",
        address: "Main Street",
        phone: "555-0100",
        logoUrl: "/uploads/business-logos/a1b2c3.webp",
      }).success).toBe(true);
    });

    it("does not allow external logo URLs", () => {
      expect(businessSettingsSchema.safeParse({
        name: "Corner Shop",
        logoUrl: "https://example.invalid/logo.png",
      }).success).toBe(false);
    });
  });

  it("rejects an invalid email", () => {
    expect(loginSchema.safeParse({ email: "nope", password: "secret" }).success).toBe(false);
  });

  it("requires a password", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
  });
});

describe("productCreateSchema", () => {
  const base = {
    name: "Coffee",
    sku: "COF-1",
    price: 500,
    variants: [{ name: "Default", sku: "COF-1-D", price: 500 }],
  };

  it("accepts a valid product with a variant", () => {
    const result = productCreateSchema.safeParse(base);
    expect(result.success).toBe(true);
  });

  it("requires at least one variant", () => {
    const result = productCreateSchema.safeParse({ ...base, variants: [] });
    expect(result.success).toBe(false);
  });

  it("rejects negative prices", () => {
    const result = productCreateSchema.safeParse({ ...base, price: -1 });
    expect(result.success).toBe(false);
  });

  it("normalizes empty optional text to null", () => {
    const result = productCreateSchema.safeParse({ ...base, barcode: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.barcode).toBeNull();
  });
});

describe("saleCreateSchema", () => {
  it("allows a held sale without payments", () => {
    const result = saleCreateSchema.safeParse({
      items: [{ variantId: "v1", quantity: 1 }],
      status: "HELD",
    });
    expect(result.success).toBe(true);
  });

  it("rejects payments on held sales", () => {
    const result = saleCreateSchema.safeParse({
      items: [{ variantId: "v1", quantity: 1 }],
      payments: [{ method: "CASH", amount: 100 }],
      status: "HELD",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an empty cart", () => {
    const result = saleCreateSchema.safeParse({ items: [], payments: [] });
    expect(result.success).toBe(false);
  });

  it("rejects a zero quantity", () => {
    const result = saleCreateSchema.safeParse({
      items: [{ variantId: "v1", quantity: 0 }],
      payments: [{ method: "CASH", amount: 100 }],
    });
    expect(result.success).toBe(false);
  });

  it("accepts an idempotent offline sale with its original checkout time", () => {
    const result = saleCreateSchema.safeParse({
      clientRequestId: "b79f69cf-1ec8-4b06-8ee1-e3d7106a9c13",
      clientCreatedAt: new Date().toISOString(),
      offlineSync: true,
      branchId: "branch-1",
      items: [{ variantId: "v1", quantity: 1 }],
      payments: [{ method: "CASH", amount: 100 }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.offlineSync).toBe(true);
      expect(result.data.clientRequestId).toBe("b79f69cf-1ec8-4b06-8ee1-e3d7106a9c13");
    }
  });

  it("rejects invalid offline sale request IDs", () => {
    const result = saleCreateSchema.safeParse({
      clientRequestId: "not-a-uuid",
      items: [{ variantId: "v1", quantity: 1 }],
    });
    expect(result.success).toBe(false);
  });

  it("requires request IDs and original timestamps for offline sales", () => {
    const result = saleCreateSchema.safeParse({
      offlineSync: true,
      items: [{ variantId: "v1", quantity: 1 }],
      payments: [],
    });
    expect(result.success).toBe(false);
  });
});
