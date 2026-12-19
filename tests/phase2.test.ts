import { describe, expect, it } from "vitest";
import { barcodeMatches, normalizeBarcode } from "@/lib/barcode";
import { calculateExchange } from "@/lib/exchanges";
import { exchangeCreateSchema } from "@/lib/validation";

describe("barcode scanning", () => {
  it("normalizes scanner whitespace and control characters", () => {
    expect(normalizeBarcode("  899-\n123  ")).toBe("899-123");
    expect(barcodeMatches("899-123", " 899123 ")).toBe(false);
    expect(barcodeMatches("899123", " 899123 ")).toBe(true);
  });
});

describe("exchanges", () => {
  it("calculates customer payments and refundable credit", () => {
    expect(calculateExchange({ returnedValue: 2000, exchangeValue: 2500 })).toEqual({
      customerPays: 500,
      refundableBalance: 0,
    });
    expect(calculateExchange({ returnedValue: 2500, exchangeValue: 2000 })).toEqual({
      customerPays: 0,
      refundableBalance: 500,
    });
  });

  it("rejects zero-value exchanges", () => {
    expect(() => calculateExchange({ returnedValue: 0, exchangeValue: 1000 })).toThrow();
  });

  it("validates duplicate and complete exchange payloads", () => {
    const valid = {
      clientRequestId: "6b69bb7d-6b83-41cf-a8ba-00bca3a7dd6a",
      saleId: "sale-1",
      items: [{ saleItemId: "sale-item-1", quantity: 1, restock: true }],
      exchangeItems: [{ variantId: "variant-1", quantity: 1, discount: 0 }],
      paymentMethod: "CASH",
    };
    expect(exchangeCreateSchema.safeParse(valid).success).toBe(true);
    expect(exchangeCreateSchema.safeParse({
      ...valid,
      exchangeItems: [
        { variantId: "variant-1", quantity: 1 },
        { variantId: "variant-1", quantity: 1 },
      ],
    }).success).toBe(false);
  });
});
