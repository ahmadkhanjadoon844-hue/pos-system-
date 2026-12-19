// Shared application types.

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  roleId: string;
  roleName: string;
  branchId: string | null;
  activeBranchId?: string | null;
  permissions: string[];
}

export interface Paginated<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorBody {
  error: string;
  details?: unknown;
}

export interface CartItem {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  unitPrice: number; // cents
  cost: number; // cents
  quantity: number;
  discount: number; // cents
  taxRate: number; // percent
  stock?: number;
  offlinePriceToken?: string;
}
