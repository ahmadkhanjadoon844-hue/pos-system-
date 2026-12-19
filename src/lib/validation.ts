import { z } from "zod";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  ORDER_STATUSES,
  PURCHASE_STATUSES,
  SALE_STATUSES,
  UNITS,
} from "./constants";

// ---- helpers ---------------------------------------------------------------

/** An optional text field: empty string and undefined both normalize to null. */
const optionalText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((v) => (v === "" || v === undefined ? null : v));

const optionalId = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v === "" || v === undefined ? null : v));

const money = z.number().int("Amount must be in integer cents").min(0);
const quantity = z.number().positive("Quantity must be greater than zero");

export const idParam = z.string().min(1);

// ---- auth ------------------------------------------------------------------

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

// ---- branches --------------------------------------------------------------

export const branchCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  code: z.string().trim().min(1, "Code is required").max(40),
  address: optionalText,
  phone: optionalText,
  isActive: z.boolean().optional().default(true),
});
export const branchUpdateSchema = branchCreateSchema.partial();
export const businessSettingsSchema = z.object({
  name: z.string().trim().min(1, "Business name is required").max(120),
  address: optionalText,
  phone: optionalText,
  logoUrl: z.string().regex(/^\/uploads\/business-logos\/[a-z0-9-]+\.(jpg|png|webp)$/i).nullable().optional(),
});

// ---- roles -----------------------------------------------------------------

export const roleCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  description: optionalText,
  permissions: z.array(z.string()).default([]),
});
export const roleUpdateSchema = roleCreateSchema.partial();

// ---- users -----------------------------------------------------------------

export const userCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  phone: optionalText,
  roleId: z.string().min(1, "Role is required"),
  branchId: optionalId,
  isActive: z.boolean().optional().default(true),
});
export const userUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().optional(),
  password: z.string().min(6).optional(),
  phone: optionalText,
  roleId: z.string().min(1).optional(),
  branchId: optionalId,
  isActive: z.boolean().optional(),
});

// ---- categories ------------------------------------------------------------

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  description: optionalText,
  isActive: z.boolean().optional().default(true),
});
export const categoryUpdateSchema = categoryCreateSchema.partial();

// ---- tax rates -------------------------------------------------------------

export const taxRateCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  rate: z.number().min(0, "Rate cannot be negative").max(100, "Rate cannot exceed 100"),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});
export const taxRateUpdateSchema = taxRateCreateSchema.partial();

// ---- products & variants ---------------------------------------------------

export const variantSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Variant name is required").max(120),
  sku: z.string().trim().min(1, "Variant SKU is required").max(64),
  barcode: optionalText,
  attributes: z.record(z.string(), z.string()).optional().nullable(),
  price: money,
  cost: money.default(0),
  isActive: z.boolean().optional().default(true),
});

export const productCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  description: optionalText,
  sku: z.string().trim().min(1, "SKU is required").max(64),
  barcode: optionalText,
  categoryId: optionalId,
  taxRateId: optionalId,
  unit: z.enum(UNITS as unknown as [string, ...string[]]).default("pcs"),
  price: money,
  cost: money.default(0),
  imageUrl: optionalText,
  trackInventory: z.boolean().optional().default(true),
  lowStockAlert: z.number().int().min(0).default(0),
  isActive: z.boolean().optional().default(true),
  variants: z.array(variantSchema).min(1, "At least one variant is required"),
});
export const productUpdateSchema = productCreateSchema.partial().extend({
  variants: z.array(variantSchema).optional(),
});

// ---- inventory -------------------------------------------------------------

export const inventoryAdjustSchema = z.object({
  variantId: z.string().min(1, "Variant is required"),
  branchId: optionalId,
  delta: z.number().refine((v) => v !== 0, "Adjustment cannot be zero"),
  note: optionalText,
  reason: z.enum(["COUNT", "DAMAGE", "EXPIRED", "LOST", "TRANSFER"]).optional().default("COUNT"),
});

// ---- suppliers -------------------------------------------------------------

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(160),
  contactName: optionalText,
  email: optionalText,
  phone: optionalText,
  address: optionalText,
  notes: optionalText,
  isActive: z.boolean().optional().default(true),
});
export const supplierUpdateSchema = supplierCreateSchema.partial();

// ---- purchases -------------------------------------------------------------

export const purchaseItemSchema = z.object({
  variantId: z.string().min(1),
  quantity,
  unitCost: money,
});

export const purchaseCreateSchema = z.object({
  supplierId: z.string().min(1, "Supplier is required"),
  branchId: optionalId,
  status: z.enum(["DRAFT", "ORDERED"] as [string, ...string[]]).optional().default("DRAFT"),
  notes: optionalText,
  discount: money.default(0),
  tax: money.default(0),
  items: z.array(purchaseItemSchema).min(1, "At least one item is required"),
});
export const purchaseUpdateSchema = z.object({
  supplierId: z.string().min(1).optional(),
  notes: optionalText,
  discount: money.optional(),
  tax: money.optional(),
  status: z.enum(PURCHASE_STATUSES.filter((s) => s !== "RECEIVED") as [string, ...string[]]).optional(),
  items: z.array(purchaseItemSchema).min(1).optional(),
});

// ---- customers -------------------------------------------------------------

export const customerCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(160),
  email: optionalText,
  phone: optionalText,
  address: optionalText,
  isActive: z.boolean().optional().default(true),
});
export const customerUpdateSchema = customerCreateSchema.partial().extend({
  loyaltyPoints: z.number().int().min(0).optional(),
});

// ---- sales -----------------------------------------------------------------

export const saleItemSchema = z.object({
  variantId: z.string().min(1, "Variant is required"),
  quantity,
  discount: money.default(0),
  offlinePriceToken: z.string().min(1).max(2048).optional(),
});

export const paymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS as unknown as [string, ...string[]]),
  amount: money,
  reference: optionalText,
});

export const saleCreateSchema = z.object({
  clientRequestId: z.string().uuid().optional(),
  clientCreatedAt: z.string().datetime({ offset: true }).optional(),
  offlineSync: z.boolean().optional().default(false),
  customerId: optionalId,
  branchId: optionalId,
  creditSale: z.boolean().optional().default(false),
  creditDays: z.number().int().min(1).max(365).optional().default(30),
  items: z.array(saleItemSchema).min(1, "Cart is empty"),
  cartDiscount: money.default(0),
  payments: z.array(paymentSchema).default([]),
  notes: optionalText,
  status: z.enum(["COMPLETED", "HELD"] as [string, ...string[]]).optional().default("COMPLETED"),
}).superRefine((input, context) => {
  if (input.status === "HELD" && input.payments.length > 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Held sales cannot include payments",
      path: ["payments"],
    });
  }
  if (input.offlineSync && !input.clientRequestId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Offline sales require a request ID",
      path: ["clientRequestId"],
    });
  }
  if (input.offlineSync && !input.clientCreatedAt) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Offline sales require their original checkout time",
      path: ["clientCreatedAt"],
    });
  }
});

export const creditPaymentSchema = z.object({
  clientRequestId: z.string().uuid(),
  method: z.enum(PAYMENT_METHODS as unknown as [string, ...string[]]),
  amount: money.refine((amount) => amount > 0, "Payment must be greater than zero"),
  reference: optionalText,
});

export const saleCompleteSchema = z.object({
  payments: z.array(paymentSchema).min(1, "At least one payment is required"),
  notes: optionalText,
});

export const orderStatusUpdateSchema = z.object({
  status: z.enum(ORDER_STATUSES as unknown as [string, ...string[]]),
});

// ---- returns ---------------------------------------------------------------

export const returnItemSchema = z.object({
  saleItemId: z.string().min(1, "Sale item is required"),
  quantity,
  restock: z.boolean().optional().default(true),
});

export const returnCreateSchema = z.object({
  clientRequestId: z.string().uuid().optional(),
  saleId: z.string().min(1, "Sale is required"),
  items: z.array(returnItemSchema).min(1, "Select at least one item to return"),
  refundMethod: z.enum(["CASH", "CARD"]),
  reason: optionalText,
}).superRefine((input, context) => {
  const saleItemIds = input.items.map((item) => item.saleItemId);
  if (new Set(saleItemIds).size !== saleItemIds.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Each sale item can only appear once per return",
      path: ["items"],
    });
  }
});

export const exchangeCreateSchema = z.object({
  clientRequestId: z.string().uuid().optional(),
  saleId: z.string().min(1, "Sale is required"),
  items: z.array(returnItemSchema).min(1, "Select at least one returned item"),
  exchangeItems: z.array(z.object({
    variantId: z.string().min(1, "Exchange variant is required"),
    quantity,
    discount: money.default(0),
  })).min(1, "Select at least one exchange item"),
  paymentMethod: z.enum(["CASH", "CARD"]),
  reason: optionalText,
}).superRefine((input, context) => {
  const saleItemIds = input.items.map((item) => item.saleItemId);
  if (new Set(saleItemIds).size !== saleItemIds.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Each sale item can only appear once per exchange",
      path: ["items"],
    });
  }
  const variantIds = input.exchangeItems.map((item) => item.variantId);
  if (new Set(variantIds).size !== variantIds.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Each exchange variant can only appear once",
      path: ["exchangeItems"],
    });
  }
});

// ---- expenses --------------------------------------------------------------

export const expenseCreateSchema = z.object({
  branchId: optionalId,
  category: z.enum(EXPENSE_CATEGORIES as unknown as [string, ...string[]]),
  amount: money.refine((v) => v > 0, "Amount must be greater than zero"),
  note: optionalText,
  incurredAt: z.string().datetime().optional(),
});
export const expenseUpdateSchema = expenseCreateSchema.partial();

// ---- audit / listing -------------------------------------------------------

export const saleListQuery = z.object({
  status: z.enum(SALE_STATUSES as unknown as [string, ...string[]]).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type SaleCreateInput = z.infer<typeof saleCreateSchema>;
export type ReturnCreateInput = z.infer<typeof returnCreateSchema>;
