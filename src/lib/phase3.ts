import { ApiError } from "./api";

export { subscriptionRestricted } from "./subscription";

export function calculateTransfer(sourceQuantity: number, transferQuantity: number): { sourceAfter: number; destinationAfter: number } {
  const source = Number(sourceQuantity);
  const transfer = Number(transferQuantity);
  if (!Number.isFinite(source) || !Number.isFinite(transfer) || transfer <= 0) {
    throw new ApiError(400, "Invalid transfer quantities");
  }
  if (source < transfer) throw new ApiError(400, "Insufficient stock at the source branch");
  return { sourceAfter: source - transfer, destinationAfter: transfer };
}

export function calculateCashDifference(expectedCash: number, countedCash: number): number {
  return Math.round(countedCash) - Math.round(expectedCash);
}

export function calculateExpectedCash(
  payments: { amount: number; type: string }[],
  cashRefunds: number,
): number {
  return payments.reduce((sum, payment) => (
    payment.type === "SALE" ||
    payment.type === "CREDIT_INITIAL" ||
    payment.type === "CREDIT_COLLECTION"
      ? sum + payment.amount
      : sum
  ), 0) - cashRefunds;
}

export async function reserveTransferStock(
  sourceQuantity: number,
  transferQuantity: number,
  decrementIfAvailable: (quantity: number) => Promise<number | null>,
): Promise<number> {
  calculateTransfer(sourceQuantity, transferQuantity);
  const sourceAfter = await decrementIfAvailable(transferQuantity);
  if (sourceAfter === null) {
    throw new ApiError(409, "Stock changed while the transfer was being processed");
  }
  return sourceAfter;
}

export function calculateStockIssue(quantity: number, issued: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(issued) || issued < 0) {
    throw new ApiError(400, "Invalid damaged, expired or lost stock quantity");
  }
  const after = quantity - issued;
  if (after < 0) throw new ApiError(400, "Stock issue exceeds on-hand quantity");
  return after;
}

export function calculateRegisterExpectedCash(input: {
  openingCash: number;
  cashSales: number;
  cashCollections: number;
  cashRefunds: number;
  expenses: number;
  supplierCashPayments: number;
}): number {
  const values = Object.values(input);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new ApiError(400, "Invalid cash register amount");
  }
  return input.openingCash + input.cashSales + input.cashCollections -
    input.cashRefunds - input.expenses - input.supplierCashPayments;
}

export function supplierBalance(receivedPurchases: number, supplierPayments: number): number {
  if (!Number.isFinite(receivedPurchases) || !Number.isFinite(supplierPayments)) {
    throw new ApiError(400, "Invalid supplier balance");
  }
  return Math.max(0, Math.round(receivedPurchases - supplierPayments));
}

export function loginAttemptRestricted(
  emailAttempts: number,
  ipAttempts: number,
): boolean {
  return emailAttempts >= 10 || ipAttempts >= 30;
}
