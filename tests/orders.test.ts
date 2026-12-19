import { describe, expect, it } from "vitest";
import { ORDER_STATUSES } from "@/lib/constants";
import { normalizeOrderStatus, orderStatusLabel } from "@/lib/orders";
import { orderStatusUpdateSchema } from "@/lib/validation";

describe("order fulfillment statuses", () => {
  it("contains all supported fulfillment states", () => {
    expect(ORDER_STATUSES).toEqual([
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "READY",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "COMPLETED",
      "CANCELLED",
    ]);
  });

  it("labels and normalizes legacy sales without a fulfillment status", () => {
    expect(orderStatusLabel("OUT_FOR_DELIVERY")).toBe("Out For Delivery");
    expect(normalizeOrderStatus(null)).toBe("COMPLETED");
    expect(normalizeOrderStatus("UNKNOWN")).toBe("COMPLETED");
  });

  it("accepts supported status updates and rejects unknown values", () => {
    expect(orderStatusUpdateSchema.safeParse({ status: "PROCESSING" }).success).toBe(true);
    expect(orderStatusUpdateSchema.safeParse({ status: "REFUNDED" }).success).toBe(false);
  });
});
