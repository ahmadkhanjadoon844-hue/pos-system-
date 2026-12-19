import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, resolveBranchId, withAuth } from "@/lib/api";
import { PAYMENT_METHOD, REPORTABLE_SALE_STATUS } from "@/lib/constants";
import {
  createCustomerTrend,
  dashboardAnalyticsRange,
  parseDashboardAnalyticsPeriod,
  summarizeCustomerSales,
} from "@/lib/dashboard-analytics";

export const GET = withAuth("dashboard.view", async (req: NextRequest, ctx) => {
  const searchParams = req.nextUrl.searchParams;
  const period = parseDashboardAnalyticsPeriod(searchParams.get("period"));
  const { from, to, groupBy } = dashboardAnalyticsRange(period);
  const branchId = resolveBranchId(ctx.user, searchParams.get("branchId"), "branches.update");
  const branchScope = branchId ? { branchId } : {};
  const reportableStatus = { in: [...REPORTABLE_SALE_STATUS] };

  const [totalCustomers, newCustomers, customerSales, payments] = await Promise.all([
    prisma.customer.count(),
    prisma.customer.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: { createdAt: true },
    }),
    prisma.sale.findMany({
      where: {
        ...branchScope,
        status: reportableStatus,
        customerId: { not: null },
        createdAt: { gte: from, lte: to },
      },
      select: { customerId: true, total: true },
    }),
    prisma.payment.findMany({
      where: {
        sale: {
          ...branchScope,
          status: reportableStatus,
          createdAt: { gte: from, lte: to },
        },
      },
      select: { method: true, amount: true },
    }),
  ]);

  const customerTrend = createCustomerTrend(from, to, groupBy);
  for (const customer of newCustomers) customerTrend.addCustomer(customer.createdAt);

  const paymentTotals = new Map<string, number>();
  for (const method of Object.values(PAYMENT_METHOD)) paymentTotals.set(method, 0);
  for (const payment of payments) {
    paymentTotals.set(payment.method, (paymentTotals.get(payment.method) ?? 0) + payment.amount);
  }

  return ok({
    period,
    totalCustomers,
    customerTrend: customerTrend.result,
    customerSales: summarizeCustomerSales(customerSales),
    payments: [...paymentTotals.entries()]
      .filter(([, total]) => total > 0)
      .map(([method, total]) => ({ method, total })),
  });
});
