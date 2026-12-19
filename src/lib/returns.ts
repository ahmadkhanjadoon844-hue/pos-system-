export function remainingReturnQuantity(quantity: number, returnedQuantity: number): number {
  return Math.max(0, quantity - returnedQuantity);
}

export function netRevenueAfterReturns(
  grossSales: number,
  taxCollected: number,
  refunds: number,
  refundedTax: number,
): number {
  return grossSales - refunds - (taxCollected - refundedTax);
}

export function netCostOfGoods(soldCost: number, returnedCost: number): number {
  return soldCost - returnedCost;
}

export function calculateReturnLineTotal({
  originalTotal,
  originalQuantity,
  returnedTotal,
  returnedQuantity,
  quantity,
}: {
  originalTotal: number;
  originalQuantity: number;
  returnedTotal: number;
  returnedQuantity: number;
  quantity: number;
}): number {
  const remainingQuantity = remainingReturnQuantity(originalQuantity, returnedQuantity);
  const remainingTotal = Math.max(0, originalTotal - returnedTotal);
  const quantityTolerance = Number.EPSILON * Math.max(1, Math.abs(originalQuantity)) * 4;
  if (
    originalQuantity <= 0 ||
    quantity <= 0 ||
    quantity - remainingQuantity > quantityTolerance
  ) {
    throw new Error("Return quantity exceeds the remaining returnable quantity");
  }

  if (quantity + quantityTolerance >= remainingQuantity) return remainingTotal;
  return Math.min(remainingTotal, Math.round((originalTotal * quantity) / originalQuantity));
}
