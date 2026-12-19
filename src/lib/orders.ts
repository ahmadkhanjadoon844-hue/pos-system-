import { ORDER_STATUSES, type OrderStatus } from "@/lib/constants";

export function isOrderStatus(value: string): value is OrderStatus {
  return ORDER_STATUSES.includes(value as OrderStatus);
}

export function normalizeOrderStatus(value: string | null): OrderStatus {
  return value && isOrderStatus(value) ? value : "COMPLETED";
}

export function orderStatusLabel(status: OrderStatus): string {
  return status
    .split("_")
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(" ");
}
