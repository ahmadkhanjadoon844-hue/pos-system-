import { describe, expect, it } from "vitest";
import {
  computeCart,
  computeChange,
  computeLine,
  isPaymentComplete,
  lineProfit,
  remainingDue,
  sumPayments,
  suggestCashTenders,
} from "@/lib/pos";

describe("computeLine", () => {
  it("computes gross, tax and total for a simple line", () => {
    const line = computeLine({ unitPrice: 1000, quantity: 2, taxRate: 10 });
    expect(line.gross).toBe(2000);
    expect(line.discount).toBe(0);
    expect(line.net).toBe(2000);
    expect(line.tax).toBe(200);
    expect(line.total).toBe(2200);
  });

  it("applies a line discount before tax", () => {
    const line = computeLine({ unitPrice: 500, quantity: 4, discount: 300, taxRate: 5 });
    expect(line.gross).toBe(2000);
    expect(line.discount).toBe(300);
    expect(line.net).toBe(1700);
    expect(line.tax).toBe(85);
    expect(line.total).toBe(1785);
  });

  it("never discounts below zero", () => {
    const line = computeLine({ unitPrice: 100, quantity: 1, discount: 9999 });
    expect(line.discount).toBe(100);
    expect(line.net).toBe(0);
    expect(line.total).toBe(0);
  });

  it("supports fractional quantities", () => {
    const line = computeLine({ unitPrice: 250, quantity: 1.5, taxRate: 0 });
    expect(line.gross).toBe(375);
    expect(line.total).toBe(375);
  });
});

describe("computeCart", () => {
  it("sums multiple lines", () => {
    const cart = computeCart([
      { unitPrice: 1000, quantity: 1, taxRate: 10 },
      { unitPrice: 500, quantity: 2, taxRate: 0 },
    ]);
    expect(cart.subtotal).toBe(2000);
    expect(cart.taxTotal).toBe(100);
    expect(cart.total).toBe(2100);
  });

  it("distributes a cart discount proportionally and taxes the discounted base", () => {
    const cart = computeCart(
      [
        { unitPrice: 1000, quantity: 1, taxRate: 10 }, // net 1000
        { unitPrice: 1000, quantity: 1, taxRate: 10 }, // net 1000
      ],
      500,
    );
    expect(cart.cartDiscount).toBe(500);
    expect(cart.netTotal).toBe(1500);
    expect(cart.discountTotal).toBe(500);
    // 10% tax on 750 per line = 150 total
    expect(cart.taxTotal).toBe(150);
    expect(cart.total).toBe(1650);
  });

  it("caps cart discount at the net subtotal", () => {
    const cart = computeCart([{ unitPrice: 1000, quantity: 1, taxRate: 0 }], 5000);
    expect(cart.cartDiscount).toBe(1000);
    expect(cart.total).toBe(0);
  });

  it("allocates a small cart discount without negative per-line discounts", () => {
    const cart = computeCart(
      Array.from({ length: 4 }, () => ({ unitPrice: 1, quantity: 1, taxRate: 0 })),
      2,
    );

    expect(cart.lines.map((line) => line.cartDiscount)).toEqual([1, 1, 0, 0]);
    expect(cart.lines.every(
      (line) => line.cartDiscount >= 0 && line.cartDiscount <= line.gross - line.discount,
    )).toBe(true);
    expect(cart.lines.reduce((sum, line) => sum + line.cartDiscount, 0)).toBe(cart.cartDiscount);
    expect(cart.total).toBe(2);
  });

  it("combines line and cart discounts", () => {
    const cart = computeCart([{ unitPrice: 1000, quantity: 1, discount: 100, taxRate: 0 }], 200);
    expect(cart.discountTotal).toBe(300);
    expect(cart.total).toBe(700);
  });
});

describe("payments", () => {
  it("sums payments", () => {
    expect(sumPayments([{ method: "CASH", amount: 500 }, { method: "CARD", amount: 1500 }])).toBe(2000);
  });

  it("computes change and never returns negative", () => {
    expect(computeChange(2500, 2000)).toBe(500);
    expect(computeChange(1500, 2000)).toBe(0);
  });

  it("detects sufficient and split payments", () => {
    expect(isPaymentComplete([{ method: "CASH", amount: 1000 }], 1000)).toBe(true);
    expect(isPaymentComplete([{ method: "CASH", amount: 400 }, { method: "CARD", amount: 600 }], 1000)).toBe(true);
    expect(isPaymentComplete([{ method: "CASH", amount: 900 }], 1000)).toBe(false);
  });

  it("computes remaining balance due", () => {
    expect(remainingDue([{ method: "CASH", amount: 400 }], 1000)).toBe(600);
    expect(remainingDue([{ method: "CASH", amount: 1200 }], 1000)).toBe(0);
  });

  it("suggests exact and rounded cash tenders for the remaining balance", () => {
    expect(suggestCashTenders(1234)).toEqual([1234, 1500, 2000]);
    expect(suggestCashTenders(500)).toEqual([500, 1000]);
    expect(suggestCashTenders(0)).toEqual([]);
    expect(suggestCashTenders(-1)).toEqual([]);
  });
});

describe("lineProfit", () => {
  it("computes profit from revenue minus cost", () => {
    expect(lineProfit(1000, 600, 3)).toBe(1200);
    expect(lineProfit(1000, 600, 1, 100)).toBe(300);
  });
});
