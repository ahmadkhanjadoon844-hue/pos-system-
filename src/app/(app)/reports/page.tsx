"use client";

import { useState } from "react";
import { useFetch } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingState, ErrorState, PageHeader, Select } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { BarChart3, CalendarRange, Download, TrendingUp } from "lucide-react";

interface Breakdown {
  by: string;
  data: { id: string; name: string; quantity: number; total: number; orders: number }[];
}

interface Finance {
  revenue: { grossSales: number; tax: number; refunds: number; netRevenue: number };
  costs: { costOfGoods: number; purchases: number; expenses: number; grossProfit: number; netProfit: number };
  estimatedCostLines: number;
}

interface Timeline {
  series: {
    bucket: string;
    netRevenue: number;
    grossProfit: number;
    netProfit: number;
    refunds: number;
    expenses: number;
    orders: number;
  }[];
  totals: {
    netRevenue: number;
    grossProfit: number;
    netProfit: number;
    refunds: number;
    expenses: number;
    orders: number;
  };
  estimatedCostLines: number;
}

interface InventoryReport {
  items: { productName: string; sku: string; quantity: number; costValue: number; retailValue: number; low: boolean }[];
  lowStock: { productName: string; sku: string; quantity: number; reorderLevel: number }[];
  totals: { units: number; costValue: number; retailValue: number; lowStockCount: number };
}

function today(): string {
  return localDate(new Date());
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDate(date);
}

function daysAgoDate(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days + 1);
  return date;
}

function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatAxisCents(cents: number): string {
  const dollars = cents / 100;
  const absolute = Math.abs(dollars);
  if (absolute >= 1_000_000) return `${dollars < 0 ? "-" : ""}$${(absolute / 1_000_000).toFixed(1)}m`;
  if (absolute >= 10_000) return `${dollars < 0 ? "-" : ""}$${(absolute / 1_000).toFixed(0)}k`;
  return formatCents(cents);
}

export default function ReportsPage() {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(today());
  const [groupBy, setGroupBy] = useState("day");
  const [breakdownBy, setBreakdownBy] = useState("product");

  const range = `from=${from}&to=${to}`;
  const finance = useFetch<Finance>(`/api/reports/finance?${range}`);
  const timeline = useFetch<Timeline>(`/api/reports/timeline?${range}&groupBy=${groupBy}`);
  const breakdown = useFetch<Breakdown>(`/api/reports/breakdowns?${range}&by=${breakdownBy}`);
  const topProducts = useFetch<Breakdown>(`/api/reports/breakdowns?${range}&by=product`);
  const inventory = useFetch<InventoryReport>("/api/reports/inventory");

  const maxTopProductQuantity = Math.max(1, ...(topProducts.data?.data.map((item) => item.quantity) ?? [1]));
  const chartValues = (timeline.data?.series ?? []).flatMap((point) => [
    point.netRevenue,
    point.netProfit,
    point.refunds,
    point.expenses,
  ]);
  const chartMin = Math.min(0, ...chartValues);
  const chartMax = Math.max(0, ...chartValues);
  const chartRange = Math.max(1, chartMax - chartMin);
  const chartX = (index: number) =>
    56 + (index * 848) / Math.max(1, (timeline.data?.series.length ?? 1) - 1);
  const chartY = (value: number) => 20 + ((chartMax - value) / chartRange) * 220;
  const chartLines = [
    { key: "netRevenue", label: "Net revenue", color: "#2563eb" },
    { key: "netProfit", label: "Net profit", color: "#059669" },
    { key: "refunds", label: "Refunds", color: "#e11d48" },
    { key: "expenses", label: "Expenses", color: "#d97706" },
  ] as const;

  function setDateRange(days: number) {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - days + 1);
    setFrom(localDate(start));
    setTo(localDate(end));
  }

  function exportReport(type: "sales" | "inventory") {
    const query = type === "sales"
      ? `?type=sales&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      : "?type=inventory";
    window.location.assign(`/api/reports/export${query}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Sales, profit, inventory and product performance from your database"
        action={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => exportReport("sales")}>
              <Download className="h-4 w-4" /> Sales CSV
            </Button>
            <Button size="sm" variant="secondary" onClick={() => exportReport("inventory")}>
              <Download className="h-4 w-4" /> Inventory CSV
            </Button>
          </div>
        }
      />

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-2 text-sm font-medium text-slate-600">
              <CalendarRange className="h-4 w-4 text-slate-400" />
              Quick range
            </span>
            {[{ label: "Today", days: 1 }, { label: "7 days", days: 7 }, { label: "30 days", days: 30 }, { label: "12 months", days: 365 }].map((preset) => {
              const active = from === localDate(daysAgoDate(preset.days)) && to === today();
              return (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => setDateRange(preset.days)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${active ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"}`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
            <Field label="Group by">
              <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
              </Select>
            </Field>
          </div>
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
        {finance.data && finance.data.estimatedCostLines > 0 && (
          <div className="mx-5 mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
            Profit for {finance.data.estimatedCostLines} historical sale or return line(s) uses the product’s current cost because no cost snapshot was recorded. Online sales preserve checkout cost; offline sales use the last signed catalog cost snapshot.
          </div>
        )}
      </Card>

      {/* Sales over time */}
      <Card>
        <CardHeader
          title="Performance trend"
          description="Net revenue, profit, refunds and expenses by selected interval — hover a point for exact values"
          action={<span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700"><TrendingUp className="h-3.5 w-3.5" />Real transactions</span>}
        />
        {timeline.loading ? (
          <LoadingState />
        ) : timeline.error ? (
          <div className="p-4"><ErrorState message={timeline.error} /></div>
        ) : timeline.data ? (
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <Metric label="Net revenue" value={formatCents(timeline.data.totals.netRevenue)} />
              <Metric label="Net profit" value={formatCents(timeline.data.totals.netProfit)} tone="emerald" />
              <Metric label="Refunds" value={formatCents(timeline.data.totals.refunds)} tone="amber" />
              <Metric label="Expenses" value={formatCents(timeline.data.totals.expenses)} />
              <Metric label="Orders" value={String(timeline.data.totals.orders)} />
              <Metric label="Gross profit" value={formatCents(timeline.data.totals.grossProfit)} />
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-100 bg-white px-2 py-3">
              <svg viewBox="0 0 960 280" className="h-64 min-w-[640px] w-full" role="img" aria-label="Net revenue, net profit, refunds and expenses over time">
                {[0, 1, 2, 3, 4].map((step) => {
                  const value = chartMax - (chartRange * step) / 4;
                  const y = 20 + (220 * step) / 4;
                  return (
                    <g key={step}>
                      <line x1="52" x2="908" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 5" />
                      <text x="48" y={y - 5} textAnchor="end" fill="#94a3b8" fontSize="10">{formatAxisCents(value)}</text>
                    </g>
                  );
                })}
                <line x1="52" x2="908" y1={chartY(0)} y2={chartY(0)} stroke="#94a3b8" strokeWidth="1.2" />
                {chartLines.map((line) => {
                  const points = timeline.data!.series.map((point, index) => `${chartX(index)},${chartY(point[line.key])}`).join(" ");
                  return (
                    <g key={line.key}>
                      <polyline points={points} fill="none" stroke={line.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                      {timeline.data!.series.map((point, index) => (
                        <circle
                          key={`${line.key}-${point.bucket}`}
                          cx={chartX(index)}
                          cy={chartY(point[line.key])}
                          r="4"
                          fill="white"
                          stroke={line.color}
                          strokeWidth="2.5"
                          tabIndex={0}
                        >
                          <title>{`${point.bucket} · ${line.label}: ${formatCents(point[line.key])}`}</title>
                        </circle>
                      ))}
                    </g>
                  );
                })}
                {timeline.data.series.map((point, index) => (
                  index % Math.max(1, Math.ceil(timeline.data!.series.length / 9)) === 0 || index === timeline.data!.series.length - 1
                    ? <text key={point.bucket} x={chartX(index)} y="266" textAnchor="middle" fill="#64748b" fontSize="10">{point.bucket}</text>
                    : null
                ))}
              </svg>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {chartLines.map((line) => (
                <span key={line.key} className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: line.color }} />
                  {line.label}
                </span>
              ))}
            </div>
            {timeline.data.estimatedCostLines > 0 && (
              <p className="text-xs text-amber-700">
                {timeline.data.estimatedCostLines} historical line(s) use current product cost as an estimate; online sales use their checkout cost and offline sales use the signed catalog cost snapshot.
              </p>
            )}
          </CardBody>
        ) : null}
      </Card>

      <Card>
        <CardHeader
          title="Top-selling products"
          description="Units sold and revenue in the selected date range"
          action={<BarChart3 className="h-5 w-5 text-brand-600" />}
        />
        {topProducts.loading ? (
          <LoadingState />
        ) : topProducts.error ? (
          <div className="p-4"><ErrorState message={topProducts.error} /></div>
        ) : (
          <CardBody className="space-y-4">
            {(topProducts.data?.data ?? []).slice(0, 10).map((product, index) => (
              <div key={product.id} title={`${product.quantity} units · ${formatCents(product.total)} revenue`}>
                <div className="mb-1.5 flex items-center justify-between gap-4 text-sm">
                  <span className="truncate font-medium text-slate-700"><span className="mr-2 text-xs text-slate-400">{String(index + 1).padStart(2, "0")}</span>{product.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">{formatNumber(product.quantity)} units · {formatCents(product.total)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-brand-600 to-sky-400" style={{ width: `${Math.max(2, (product.quantity / maxTopProductQuantity) * 100)}%` }} />
                </div>
              </div>
            ))}
            {(topProducts.data?.data ?? []).length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">No product sales in this range.</p>
            )}
          </CardBody>
        )}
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
