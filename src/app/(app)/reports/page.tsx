"use client";

import { useState } from "react";
import { useFetch } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Badge, Card, CardBody, CardHeader, Field, Input, LoadingState, ErrorState, PageHeader, Select } from "@/components/ui";
import { formatNumber } from "@/lib/format";

interface SalesReport {
  series: { bucket: string; total: number; tax: number; discount: number; orders: number }[];
  totals: { total: number; tax: number; discount: number; orders: number };
  averageOrder: number;
}

interface Breakdown {
  by: string;
  data: { id: string; name: string; quantity: number; total: number; orders: number }[];
}

interface Finance {
  revenue: { grossSales: number; tax: number; refunds: number; netRevenue: number };
  costs: { costOfGoods: number; purchases: number; expenses: number; grossProfit: number; netProfit: number };
}

interface InventoryReport {
  items: { productName: string; sku: string; quantity: number; costValue: number; retailValue: number; low: boolean }[];
  lowStock: { productName: string; sku: string; quantity: number; reorderLevel: number }[];
  totals: { units: number; costValue: number; retailValue: number; lowStockCount: number };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export default function ReportsPage() {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(today());
  const [groupBy, setGroupBy] = useState("day");
  const [breakdownBy, setBreakdownBy] = useState("product");

  const range = `from=${from}&to=${to}`;
  const sales = useFetch<SalesReport>(`/api/reports/sales?${range}&groupBy=${groupBy}`);
  const finance = useFetch<Finance>(`/api/reports/finance?${range}`);
  const breakdown = useFetch<Breakdown>(`/api/reports/breakdowns?${range}&by=${breakdownBy}`);
  const inventory = useFetch<InventoryReport>("/api/reports/inventory");

  const maxRevenue = Math.max(1, ...(sales.data?.series.map((point) => point.total) ?? [1]));

  return (
    <div className="space-y-6">
      <PageHeader title="Reports & Analytics" description="Live figures from your database" />

      <Card>
        <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Group by">
            <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </Select>
          </Field>
        </CardBody>
      </Card>

      {/* Finance summary */}
      <Card>
        <CardHeader title="Finance summary" description="Revenue, costs and profit for the selected range" />
        {finance.loading ? (
          <LoadingState />
        ) : finance.error ? (
          <div className="p-4"><ErrorState message={finance.error} /></div>
        ) : finance.data ? (
          <CardBody className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <Metric label="Gross sales" value={formatCents(finance.data.revenue.grossSales)} />
            <Metric label="Refunds" value={`-${formatCents(finance.data.revenue.refunds)}`} />
            <Metric label="Net revenue" value={formatCents(finance.data.revenue.netRevenue)} />
            <Metric label="Cost of goods" value={formatCents(finance.data.costs.costOfGoods)} />
            <Metric label="Expenses" value={formatCents(finance.data.costs.expenses)} />
            <Metric label="Purchases" value={formatCents(finance.data.costs.purchases)} />
            <Metric label="Gross profit" value={formatCents(finance.data.costs.grossProfit)} tone="emerald" />
            <Metric label="Net profit" value={formatCents(finance.data.costs.netProfit)} tone="emerald" />
            <Metric label="Tax collected" value={formatCents(finance.data.revenue.tax)} />
          </CardBody>
        ) : null}
      </Card>

      {/* Sales over time */}
      <Card>
        <CardHeader title="Sales over time" description="Completed sales" />
        {sales.loading ? (
          <LoadingState />
        ) : sales.error ? (
          <div className="p-4"><ErrorState message={sales.error} /></div>
        ) : sales.data ? (
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Metric label="Total sales" value={formatCents(sales.data.totals.total)} />
              <Metric label="Orders" value={String(sales.data.totals.orders)} />
              <Metric label="Average order" value={formatCents(sales.data.averageOrder)} />
              <Metric label="Tax" value={formatCents(sales.data.totals.tax)} />
            </div>
            {sales.data.series.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No sales in this range.</p>
            ) : (
              <div className="flex h-40 items-end gap-2">
                {sales.data.series.map((point) => (
                  <div key={point.bucket} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex w-full flex-1 items-end">
                      <div className="w-full rounded-t bg-brand-500" style={{ height: `${Math.max(4, (point.total / maxRevenue) * 100)}%` }} title={formatCents(point.total)} />
                    </div>
                    <span className="truncate text-[10px] text-slate-500">{point.bucket}</span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        ) : null}
      </Card>

      {/* Breakdowns */}
      <Card>
        <CardHeader
          title="Breakdown"
          action={
            <Select value={breakdownBy} onChange={(e) => setBreakdownBy(e.target.value)} className="w-40">
              <option value="product">By product</option>
              <option value="category">By category</option>
              <option value="cashier">By cashier</option>
              <option value="branch">By branch</option>
            </Select>
          }
        />
        {breakdown.loading ? (
          <LoadingState />
        ) : breakdown.error ? (
          <div className="p-4"><ErrorState message={breakdown.error} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3 text-right">Units</th>
                  <th className="px-4 py-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(breakdown.data?.data ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2">{row.name}</td>
                    <td className="px-4 py-2 text-right">{formatNumber(row.quantity)}</td>
                    <td className="px-4 py-2 text-right">{formatCents(row.total)}</td>
                  </tr>
                ))}
                {(breakdown.data?.data ?? []).length === 0 && (
                  <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-500">No data in this range.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Inventory */}
      <Card>
        <CardHeader title="Inventory valuation & low stock" />
        {inventory.loading ? (
          <LoadingState />
        ) : inventory.error ? (
          <div className="p-4"><ErrorState message={inventory.error} /></div>
        ) : inventory.data ? (
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Metric label="Stock units" value={formatNumber(inventory.data.totals.units)} />
              <Metric label="Cost value" value={formatCents(inventory.data.totals.costValue)} />
              <Metric label="Retail value" value={formatCents(inventory.data.totals.retailValue)} />
              <Metric label="Low stock items" value={String(inventory.data.totals.lowStockCount)} tone="amber" />
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-800">Low stock</p>
              {inventory.data.lowStock.length === 0 ? (
                <p className="text-sm text-slate-500">No items at or below their reorder level.</p>
              ) : (
                <div className="space-y-1">
                  {inventory.data.lowStock.map((item) => (
                    <div key={item.sku} className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
                      <span>{item.productName} <span className="text-xs text-slate-400">{item.sku}</span></span>
                      <span className="flex items-center gap-2">
                        <Badge tone="amber">{item.quantity} left</Badge>
                        <span className="text-xs text-slate-500">reorder at {item.reorderLevel}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardBody>
        ) : null}
      </Card>
    </div>
  );
}

function Metric({ label, value, tone = "slate" }: { label: string; value: string; tone?: "slate" | "emerald" | "amber" }) {
  const tones = {
    slate: "text-slate-900",
    emerald: "text-emerald-600",
    amber: "text-amber-600",
  };
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-semibold ${tones[tone]}`}>{value}</p>
    </div>
  );
}
