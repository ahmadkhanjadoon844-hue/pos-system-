import { describe, expect, it } from "vitest";
import { returnCreateSchema } from "@/lib/validation";
import { calculateReturnLineTotal, netCostOfGoods, netRevenueAfterReturns, remainingReturnQuantity } from "@/lib/returns";

describe("return calculations", () => {
  it("calculates partial refunds from the original sale-line total", () => {
    expect(calculateReturnLineTotal({
      originalTotal: 1000,
      originalQuantity: 4,
      returnedTotal: 0,
      returnedQuantity: 0,
      quantity: 2,
    })).toBe(500);
  });

  it("caps the final partial refund to the exact remaining cents", () => {
    const args = {
      originalTotal: 100,
      originalQuantity: 3,
      returnedTotal: 33,
      returnedQuantity: 1,
      quantity: 2,
    };
    expect(calculateReturnLineTotal(args)).toBe(67);
  });

  it("rejects returns that exceed the unreturned quantity", () => {
    expect(() => calculateReturnLineTotal({
      originalTotal: 1000,
      originalQuantity: 2,
      returnedTotal: 500,
      returnedQuantity: 1,
      quantity: 1.01,
    })).toThrow("Return quantity exceeds the remaining returnable quantity");
    expect(remainingReturnQuantity(2, 3)).toBe(0);
  });

  it("does not grant the final-item refund for a meaningfully smaller fractional quantity", () => {
    expect(calculateReturnLineTotal({
      originalTotal: 10000,
      originalQuantity: 0.00000001,
      returnedTotal: 0,
      returnedQuantity: 0,
      quantity: 0.0000000095,
    })).toBe(9500);
  });

  it("accounts for tax and restocked cost when reporting refunds", () => {
    expect(netRevenueAfterReturns(11000, 1000, 11000, 1000)).toBe(0);
    expect(netRevenueAfterReturns(11000, 1000, 5500, 500)).toBe(5000);
    expect(netCostOfGoods(6000, 2000)).toBe(4000);
  });
});

describe("return request validation", () => {
  const validRequest = {
    clientRequestId: "6b69bb7d-6b83-41cf-a8ba-00bca3a7dd6a",
    saleId: "sale-id",
    items: [{ saleItemId: "sale-item-id", quantity: 1 }],
    refundMethod: "CASH",
  };

  it("accepts cash/card methods and idempotency keys", () => {
    expect(returnCreateSchema.safeParse(validRequest).success).toBe(true);
    expect(returnCreateSchema.safeParse({ ...validRequest, refundMethod: "BANK" }).success).toBe(false);
  });

  it("rejects duplicate sale item lines in one return", () => {
    const result = returnCreateSchema.safeParse({
      ...validRequest,
      items: [
        { saleItemId: "same-item", quantity: 1 },
        { saleItemId: "same-item", quantity: 1 },
      ],
    });
    expect(result.success).toBe(false);
  });
});
