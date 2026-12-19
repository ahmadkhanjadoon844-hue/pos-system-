import { describe, expect, it } from "vitest";
import {
  cashRefundAfterCredit,
  creditAppliedToReturn,
  outstandingCreditBalance,
  paymentBalanceAfterCollection,
} from "@/lib/credit";

describe("customer credit balances", () => {
  it("calculates the remaining amount after collections and returns", () => {
    expect(outstandingCreditBalance(12_500, 3_000, 1_500)).toBe(8_000);
  });

  it("never produces a negative balance when a credit invoice is settled or returned", () => {
    expect(outstandingCreditBalance(10_000, 10_000, 0)).toBe(0);
    expect(outstandingCreditBalance(10_000, 2_000, 9_000)).toBe(0);
  });

  it("reduces the balance by a collection without allowing underflow", () => {
    expect(paymentBalanceAfterCollection(7_500, 2_500)).toBe(5_000);
    expect(paymentBalanceAfterCollection(2_500, 7_500)).toBe(0);
  });

  it("applies returned value to outstanding credit before issuing cash or card refunds", () => {
    expect(creditAppliedToReturn(4_000, 7_000)).toBe(4_000);
    expect(creditAppliedToReturn(8_000, 7_000)).toBe(7_000);
    expect(cashRefundAfterCredit(8_000, 7_000)).toBe(1_000);
    expect(cashRefundAfterCredit(4_000, 4_000)).toBe(0);
  });
});
