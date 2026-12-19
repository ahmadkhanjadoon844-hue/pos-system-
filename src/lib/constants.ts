// Shared domain constants and status/method catalogs.
// SQLite has no native enums in Prisma, so these string constants are the
// single source of truth, enforced by Zod at the API boundary.

export const CURRENCY = "USD";
export const CURRENCY_LOCALE = "en-US";
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const SESSION_COOKIE = "pos_session";

export const SALE_STATUS = {
  COMPLETED: "COMPLETED",
  HELD: "HELD",
  VOID: "VOID",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
} as const;
export type SaleStatus = (typeof SALE_STATUS)[keyof typeof SALE_STATUS];
export const SALE_STATUSES = Object.values(SALE_STATUS);

// Sale statuses that represent realised revenue for reporting. Returns are
// subtracted separately, so partially/fully refunded sales must still appear in
// gross sales and breakdowns rather than disappearing when a refund is made.
export const REPORTABLE_SALE_STATUS = [
  SALE_STATUS.COMPLETED,
  SALE_STATUS.PARTIALLY_REFUNDED,
  SALE_STATUS.REFUNDED,
] as const;
export const ORDERABLE_SALE_STATUS = [...REPORTABLE_SALE_STATUS, SALE_STATUS.VOID] as const;

export const ORDER_STATUS = {
  PENDING: "PENDING",
  CONFIRMED: "CONFIRMED",
  PROCESSING: "PROCESSING",
  READY: "READY",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;
export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];
export const ORDER_STATUSES = Object.values(ORDER_STATUS);

export const PAYMENT_METHOD = {
  CASH: "CASH",
  CARD: "CARD",
  DEBIT_CARD: "DEBIT_CARD",
  CREDIT_CARD: "CREDIT_CARD",
  BANK: "BANK",
} as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];
export const PAYMENT_METHODS = Object.values(PAYMENT_METHOD);

export const PURCHASE_STATUS = {
  DRAFT: "DRAFT",
  ORDERED: "ORDERED",
  RECEIVED: "RECEIVED",
  CANCELLED: "CANCELLED",
} as const;
export type PurchaseStatus = (typeof PURCHASE_STATUS)[keyof typeof PURCHASE_STATUS];
export const PURCHASE_STATUSES = Object.values(PURCHASE_STATUS);

export const STOCK_MOVEMENT_TYPE = {
  PURCHASE: "PURCHASE",
  SALE: "SALE",
  RETURN: "RETURN",
  ADJUSTMENT: "ADJUSTMENT",
  TRANSFER_IN: "TRANSFER_IN",
  TRANSFER_OUT: "TRANSFER_OUT",
} as const;
export type StockMovementType =
  (typeof STOCK_MOVEMENT_TYPE)[keyof typeof STOCK_MOVEMENT_TYPE];

export const AUDIT_ACTION = {
  LOGIN: "LOGIN",
  LOGOUT: "LOGOUT",
  CREATE: "CREATE",
  UPDATE: "UPDATE",
  DELETE: "DELETE",
  ADJUST: "ADJUST",
  SALE: "SALE",
  RECEIVE: "RECEIVE",
  REFUND: "REFUND",
} as const;

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Utilities",
  "Salaries",
  "Supplies",
  "Maintenance",
  "Marketing",
  "Transport",
  "Other",
] as const;

export const UNITS = ["pcs", "kg", "g", "ltr", "ml", "box", "pack", "dozen"] as const;
