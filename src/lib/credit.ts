export function outstandingCreditBalance(total: number, paid: number, returned: number): number {
  return Math.max(0, total - paid - returned);
}

export function paymentBalanceAfterCollection(balance: number, amount: number): number {
  return Math.max(0, balance - amount);
}

export function creditAppliedToReturn(returnTotal: number, balance: number): number {
  return Math.min(Math.max(0, returnTotal), Math.max(0, balance));
}

export function cashRefundAfterCredit(returnTotal: number, creditApplied: number): number {
  return Math.max(0, returnTotal - creditApplied);
}
