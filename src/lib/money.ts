// Money utilities. All monetary values are stored and computed as integer
// minor units (cents) to avoid floating-point rounding errors.

import { CURRENCY, CURRENCY_LOCALE } from "./constants";

/** Convert a human amount (e.g. "12.34" or 12.34) into integer cents. */
export function toCents(value: string | number): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Invalid amount");
    return Math.round(value * 100);
  }
  const normalized = String(value).trim().replace(/,/g, "");
  if (normalized === "" || !/^-?\d+(\.\d+)?$/.test(normalized)) {
    throw new Error("Invalid amount");
  }
  return Math.round(Number(normalized) * 100);
}

/** Cents -> decimal number (display/aggregation only, never for storage). */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/** Format integer cents as a localized currency string. */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat(CURRENCY_LOCALE, {
    style: "currency",
    currency: CURRENCY,
  }).format((cents || 0) / 100);
}

/** Round a cents value to the nearest integer cent (banker-safe via Math.round). */
export function roundCents(value: number): number {
  return Math.round(value);
}
