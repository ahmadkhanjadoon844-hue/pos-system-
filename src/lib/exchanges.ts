import { ApiError } from "./api";

export interface ExchangeCalculationInput {
  returnedValue: number;
  exchangeValue: number;
}

export function calculateExchange(
  input: ExchangeCalculationInput,
): { customerPays: number; refundableBalance: number } {
  const returnedValue = Math.max(0, Math.round(input.returnedValue));
  const exchangeValue = Math.max(0, Math.round(input.exchangeValue));
  if (returnedValue === 0) throw new ApiError(400, "The returned item value must be greater than zero");
  if (exchangeValue === 0) throw new ApiError(400, "The exchange item value must be greater than zero");
  return {
    customerPays: Math.max(0, exchangeValue - returnedValue),
    refundableBalance: Math.max(0, returnedValue - exchangeValue),
  };
}
