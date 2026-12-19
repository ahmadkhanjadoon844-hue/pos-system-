import { describe, expect, it } from "vitest";
import {
  calculateCashDifference,
  calculateExpectedCash,
  calculateRegisterExpectedCash,
  calculateStockIssue,
  calculateTransfer,
  reserveTransferStock,
  subscriptionRestricted,
  supplierBalance,
  loginAttemptRestricted,
} from "@/lib/phase3";

describe("Phase 3 stock and financial calculations", () => {
  it("calculates branch transfers without allowing negative source stock", () => {
    expect(calculateTransfer(12, 4)).toEqual({ sourceAfter: 8, destinationAfter: 4 });
    expect(() => calculateTransfer(2, 3)).toThrow();
  });

  it("calculates damaged, expired and lost stock safely", () => {
    expect(calculateStockIssue(10, 3)).toBe(7);
    expect(() => calculateStockIssue(2, 5)).toThrow();
  });

  it("calculates cash reconciliation differences to the cent", () => {
    expect(calculateCashDifference(12345, 12000)).toBe(-345);
    expect(calculateCashDifference(10000, 10025)).toBe(25);
    expect(calculateExpectedCash([
      { amount: 800, type: "SALE" },
      { amount: 200, type: "CREDIT_COLLECTION" },
      { amount: 100, type: "REFUND" },
    ], 250)).toBe(750);
  });

  it("prevents concurrent transfers from reserving the same stock", async () => {
    let stock = 5;
    const reserve = async (quantity: number) => reserveTransferStock(
      stock,
      quantity,
      async (requested) => {
        if (stock < requested) return null;
        stock -= requested;
        return stock;
      },
    );
    const results = await Promise.allSettled([reserve(4), reserve(4)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(stock).toBe(1);
  });

  it("keeps concurrent cash reconciliation calculations isolated", async () => {
    const payments = [{ amount: 1500, type: "SALE" }, { amount: 300, type: "CREDIT_COLLECTION" }];
    const snapshots = await Promise.all([
      Promise.resolve(calculateCashDifference(calculateExpectedCash(payments, 200), 1700)),
      Promise.resolve(calculateCashDifference(calculateExpectedCash(payments, 200), 1600)),
    ]);
    expect(snapshots).toEqual([100, 0]);
  });

  it("applies trial and subscription expiry restrictions", () => {
    expect(subscriptionRestricted("ACTIVE", null)).toBe(false);
    expect(subscriptionRestricted("SUSPENDED", null)).toBe(true);
    expect(subscriptionRestricted("TRIAL", new Date("2020-01-01T00:00:00.000Z"))).toBe(true);
  });

  it("calculates cash register expected cash including collections and outflows", () => {
    expect(calculateRegisterExpectedCash({
      openingCash: 10000,
      cashSales: 5000,
      cashCollections: 2000,
      cashRefunds: 750,
      expenses: 1000,
      supplierCashPayments: 1500,
    })).toBe(13750);
  });

  it("never exposes a negative supplier balance", () => {
    expect(supplierBalance(10000, 4000)).toBe(6000);
    expect(supplierBalance(1000, 5000)).toBe(0);
  });

  it("throttles excessive email or IP login attempts", () => {
    expect(loginAttemptRestricted(9, 29)).toBe(false);
    expect(loginAttemptRestricted(10, 0)).toBe(true);
    expect(loginAttemptRestricted(0, 30)).toBe(true);
  });
});
