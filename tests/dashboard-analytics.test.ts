import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  createCustomerTrend,
  dashboardAnalyticsRange,
  parseDashboardAnalyticsPeriod,
  summarizeCustomerSales,
} from "@/lib/dashboard-analytics";

describe("dashboard analytics periods", () => {
  it("defaults to a 30-day period and rejects unsupported periods", () => {
    expect(parseDashboardAnalyticsPeriod(null)).toBe("30d");
    expect(parseDashboardAnalyticsPeriod("7d")).toBe("7d");
    expect(() => parseDashboardAnalyticsPeriod("all")).toThrow(ApiError);
  });

  it("creates daily and monthly date ranges", () => {
    const now = new Date("2026-10-25T12:00:00.000Z");

    expect(dashboardAnalyticsRange("7d", now)).toEqual({
      from: new Date("2026-10-19T00:00:00.000Z"),
      to: now,
      groupBy: "day",
    });
    expect(dashboardAnalyticsRange("12m", now)).toEqual({
      from: new Date("2025-11-01T00:00:00.000Z"),
      to: now,
      groupBy: "month",
    });
  });
});

describe("customer dashboard metrics", () => {
  it("fills empty registration buckets and counts customers by registration date", () => {
    const trend = createCustomerTrend(
      new Date("2026-10-01T00:00:00.000Z"),
      new Date("2026-10-03T23:59:59.999Z"),
      "day",
    );

    trend.addCustomer(new Date("2026-10-01T09:00:00.000Z"));
    trend.addCustomer(new Date("2026-10-01T15:00:00.000Z"));
    trend.addCustomer(new Date("2026-10-03T12:00:00.000Z"));

    expect(trend.result).toEqual([
      { date: "2026-10-01", customers: 2 },
      { date: "2026-10-02", customers: 0 },
      { date: "2026-10-03", customers: 1 },
    ]);
  });

  it("calculates returning customers, average visits, and average spend from linked sales", () => {
    expect(summarizeCustomerSales([
      { customerId: "customer-1", total: 1000 },
      { customerId: "customer-1", total: 3000 },
      { customerId: "customer-2", total: 2000 },
      { customerId: null, total: 5000 },
    ])).toEqual({
      returningCustomers: 1,
      activeCustomers: 2,
      averageVisits: 1.5,
      averageSpendPerVisit: 2000,
    });
  });
});
