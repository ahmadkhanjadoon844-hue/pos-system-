import { ApiError } from "./api";
import { bucketKey, bucketKeysInRange, type GroupBy } from "./reports";

export type DashboardAnalyticsPeriod = "7d" | "30d" | "12m";

export function parseDashboardAnalyticsPeriod(value: string | null): DashboardAnalyticsPeriod {
  if (value === null || value === "30d") return "30d";
  if (value === "7d" || value === "12m") return value;
  throw new ApiError(400, "Analytics period must be 7d, 30d, or 12m");
}

export function dashboardAnalyticsRange(
  period: DashboardAnalyticsPeriod,
  now = new Date(),
): { from: Date; to: Date; groupBy: GroupBy } {
  const to = new Date(now);
  let from: Date;
  let groupBy: GroupBy;

  if (period === "12m") {
    from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 11, 1));
    groupBy = "month";
  } else {
    const days = period === "7d" ? 7 : 30;
    from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate() - days + 1));
    groupBy = "day";
  }

  return { from, to, groupBy };
}

export function createCustomerTrend(from: Date, to: Date, groupBy: GroupBy) {
  const keys = bucketKeysInRange(from, to, groupBy);
  const counts = new Map(keys.map((key) => [key, 0]));

  return {
    addCustomer(createdAt: Date) {
      const key = bucketKey(createdAt, groupBy);
      if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
    },
    get result() {
      return keys.map((date) => ({ date, customers: counts.get(date) ?? 0 }));
    },
  };
}

export function summarizeCustomerSales(
  sales: { customerId: string | null; total: number }[],
) {
  const visitsByCustomer = new Map<string, number>();
  let customerSales = 0;
  let customerSalesTotal = 0;

  for (const sale of sales) {
    if (!sale.customerId) continue;
    visitsByCustomer.set(sale.customerId, (visitsByCustomer.get(sale.customerId) ?? 0) + 1);
    customerSales += 1;
    customerSalesTotal += sale.total;
  }

  return {
    returningCustomers: [...visitsByCustomer.values()].filter((visits) => visits > 1).length,
    activeCustomers: visitsByCustomer.size,
    averageVisits: visitsByCustomer.size ? customerSales / visitsByCustomer.size : 0,
    averageSpendPerVisit: customerSales ? Math.round(customerSalesTotal / customerSales) : 0,
  };
}
