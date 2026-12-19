// Pure POS / financial calculation logic (no I/O) — fully unit tested.
// All monetary values are integer cents; quantities may be fractional.

export interface CartLineInput {
  unitPrice: number; // cents per unit
  quantity: number;
  discount?: number; // line discount in cents (off gross)
  taxRate?: number; // percentage, e.g. 15
}

export interface CartLineComputed {
  gross: number;
  discount: number;
  cartDiscount: number;
  net: number; // taxable base after all discounts
  taxRate: number;
  tax: number;
  total: number;
}

export interface CartTotals {
  lines: CartLineComputed[];
  itemCount: number;
  subtotal: number; // gross before any discount
  lineDiscountTotal: number;
  cartDiscount: number;
  discountTotal: number; // line + cart discounts
  netTotal: number; // taxable base
  taxTotal: number;
  total: number;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(Math.round(value), min), max);
}

/** Compute a single line's gross, discount, net and tax. */
export function computeLine(input: CartLineInput): CartLineComputed {
  const quantity = Number.isFinite(input.quantity) ? input.quantity : 0;
  const unitPrice = Number.isFinite(input.unitPrice) ? Math.round(input.unitPrice) : 0;
  const gross = Math.round(unitPrice * quantity);
  const discount = clampInt(input.discount ?? 0, 0, Math.max(gross, 0));
  const net = gross - discount;
  const taxRate = Number.isFinite(input.taxRate) ? Math.max(input.taxRate ?? 0, 0) : 0;
  const tax = Math.round((net * taxRate) / 100);
  return { gross, discount, cartDiscount: 0, net, taxRate, tax, total: net + tax };
}

/**
 * Compute cart totals with optional cart-level discount (cents) distributed
 * proportionally across lines so tax is charged on discounted amounts.
 */
export function computeCart(lines: CartLineInput[], cartDiscount = 0): CartTotals {
  const base = lines.map(computeLine);
  const netSum = base.reduce((sum, line) => sum + line.net, 0);
  const appliedCartDiscount = clampInt(cartDiscount, 0, Math.max(netSum, 0));

  const cartDiscountShares = base.map(() => 0);
  if (netSum > 0 && appliedCartDiscount > 0) {
    const remainders = base.map((line, index) => {
      const exactShare = (appliedCartDiscount * line.net) / netSum;
      cartDiscountShares[index] = Math.floor(exactShare);
      return { index, remainder: exactShare - cartDiscountShares[index] };
    });
    let remaining = appliedCartDiscount - cartDiscountShares.reduce((sum, share) => sum + share, 0);
    remainders.sort((a, b) => b.remainder - a.remainder);
    for (const { index } of remainders) {
      if (remaining === 0) break;
      if (cartDiscountShares[index] < base[index].net) {
        cartDiscountShares[index] += 1;
        remaining -= 1;
      }
    }
  }

  const computed: CartLineComputed[] = base.map((line, index) => {
    const share = cartDiscountShares[index];
    const net = line.net - share;
    const tax = Math.round((net * line.taxRate) / 100);
    return { ...line, cartDiscount: share, net, tax, total: net + tax };
  });

  const subtotal = base.reduce((sum, line) => sum + line.gross, 0);
  const lineDiscountTotal = base.reduce((sum, line) => sum + line.discount, 0);
  const netTotal = computed.reduce((sum, line) => sum + line.net, 0);
  const taxTotal = computed.reduce((sum, line) => sum + line.tax, 0);

  return {
    lines: computed,
    itemCount: lines.length,
    subtotal,
    lineDiscountTotal,
    cartDiscount: appliedCartDiscount,
    discountTotal: lineDiscountTotal + appliedCartDiscount,
    netTotal,
    taxTotal,
    total: netTotal + taxTotal,
  };
}

export interface PaymentInput {
  method: string;
  amount: number;
}

export function sumPayments(payments: PaymentInput[]): number {
  return payments.reduce((sum, payment) => sum + Math.round(payment.amount || 0), 0);
}

/** Change owed to the customer (never negative). */
export function computeChange(paidTotal: number, total: number): number {
  return Math.max(0, Math.round(paidTotal) - Math.round(total));
}

/** Whether the tendered payments cover the total. */
export function isPaymentComplete(payments: PaymentInput[], total: number): boolean {
  return sumPayments(payments) >= Math.round(total);
}

/** Remaining balance due after partial payments. */
export function remainingDue(payments: PaymentInput[], total: number): number {
  return Math.max(0, Math.round(total) - sumPayments(payments));
}

/** Common cash amounts that cover the remaining balance, in cents. */
export function suggestCashTenders(due: number): number[] {
  const remaining = Math.max(0, Math.round(due));
  if (remaining === 0) return [];

  return Array.from(
    new Set([
      remaining,
      Math.ceil(remaining / 500) * 500,
      Math.ceil(remaining / 1000) * 1000,
    ]),
  );
}

/** Profit for a line given unit cost (cents). */
export function lineProfit(unitPrice: number, unitCost: number, quantity: number, discount = 0): number {
  const revenue = Math.round(unitPrice * quantity) - Math.round(discount);
  const cost = Math.round(unitCost * quantity);
  return revenue - cost;
}
