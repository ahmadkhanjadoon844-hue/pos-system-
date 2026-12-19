"use client";

import Link from "next/link";
import { useState } from "react";
import { useFetch } from "@/lib/hooks";
import { Badge, Card, CardBody, CardHeader, LoadingState, ErrorState } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { formatCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import {
  DollarSign,
  Users,
  Package,
  AlertTriangle,
  Wallet,
  TrendingUp,
  CalendarDays,
  BarChart3,
  ArrowUpRight,
  ArrowRight,
  Plus,
  ShoppingCart,
  Boxes,
} from "lucide-react";

interface Summary {
  today: { total: number; grossSales: number; refunds: number; orders: number };
  totals: { total: number; grossSales: number; refunds: number; orders: number };
  counts: { customers: number; products: number; activeProducts: number; lowStock: number };
  revenueSeries: { date: string; total: number; grossSales: number; refunds: number; orders: number }[];
  inventory: { units: number; costValue: number; retailValue: number };
  recentSales: {
    id: string;
    reference: string;
    total: number;
    status: string;
    createdAt: string;
    customer: { name: string } | null;
    user: { name: string };
    _count: { items: number };
  }[];
}

type AnalyticsPeriod = "7d" | "30d" | "12m";

interface DashboardAnalytics {
  period: AnalyticsPeriod;
  totalCustomers: number;
  customerTrend: { date: string; customers: number }[];
  customerSales: {
    returningCustomers: number;
    activeCustomers: number;
    averageVisits: number;
    averageSpendPerVisit: number;
  };
  payments: { method: string; total: number }[];
}

interface CreditReport {
  from: string;
  to: string;
  groupBy: "day" | "week" | "month" | "year";
  totals: { creditSales: number; outstanding: number; paymentsCollected: number; overdue: number };
  series: { date: string; creditSales: number; paymentsCollected: number }[];
}

const paymentColors = ["#38c8df", "#5eea72", "#ffd84d", "#6689f5", "#bd70f5"];

function paymentMethodLabel(method: string): string {
  if (method === "CASH") return "Cash";
  if (method === "CARD") return "Card";
  if (method === "BANK") return "Bank transfer";
  return method.replaceAll("_", " ").toLocaleLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function StatCard({
  label,
  value,
  icon: Icon,
  href,
  tone = "brand",
  hint,
  eyebrow,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
  tone?: "brand" | "emerald" | "amber" | "purple";
  hint?: string;
  eyebrow?: string;
}) {
  const tones = {
    brand: { background: "from-indigo-600 to-blue-500" },
    emerald: { background: "from-cyan-500 to-teal-500" },
    amber: { background: "from-pink-600 to-rose-500" },
    purple: { background: "from-purple-600 to-fuchsia-600" },
  };
  return (
    <Link href={href} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2">
      <Card className={`dashboard-stat-card relative h-full overflow-hidden border-transparent bg-gradient-to-br ${tones[tone].background} shadow-lg shadow-slate-950/20 transition-all duration-200 hover:-translate-y-1 hover:shadow-xl`}>
        <div aria-hidden="true" className="pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full border-[16px] border-white/[0.08]" />
        <CardBody className="relative flex min-h-[154px] flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              {eyebrow && <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/70">{eyebrow}</p>}
              <p className="text-sm font-medium text-white/80">{label}</p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white">
              <Icon className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="mt-5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[26px] font-semibold leading-none tracking-tight text-white">{value}</p>
              {hint && <p className="mt-2 text-xs text-white/75">{hint}</p>}
            </div>
            <ArrowUpRight className="mb-0.5 h-4 w-4 shrink-0 text-white/70 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" />
          </div>
        </CardBody>
      </Card>
    </Link>
  );
}

export default function DashboardPage() {
  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>("30d");
  const [revenuePeriod, setRevenuePeriod] = useState<AnalyticsPeriod>("7d");
  const [creditFrom, setCreditFrom] = useState("");
  const [creditTo, setCreditTo] = useState("");
  const [creditGroupBy, setCreditGroupBy] = useState<"day" | "week" | "month" | "year">("day");
  const creditParams = new URLSearchParams({ groupBy: creditGroupBy });
  if (creditFrom) creditParams.set("from", creditFrom);
  if (creditTo) creditParams.set("to", creditTo);
  const { data, loading, error } = useFetch<Summary>(`/api/reports/summary?period=${revenuePeriod}`);
  const {
    data: analytics,
    loading: analyticsLoading,
    error: analyticsError,
  } = useFetch<DashboardAnalytics>(`/api/reports/dashboard-analytics?period=${analyticsPeriod}`);
  const creditReport = useFetch<CreditReport>(`/api/reports/credit?${creditParams.toString()}`);

  if (loading) return <LoadingState label="Loading dashboard…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  const maxRevenue = Math.max(1, ...data.revenueSeries.map((point) => point.grossSales));
  const chartTop = 20;
  const chartBottom = 205;
  const chartLeft = 18;
  const chartRight = 882;
  const chartX = (index: number) =>
    chartLeft + (index * (chartRight - chartLeft)) / Math.max(1, data.revenueSeries.length - 1);
  const chartY = (value: number) => chartBottom - (Math.max(0, value) / maxRevenue) * (chartBottom - chartTop);
  const chartLine = data.revenueSeries
    .map((point, index) => `${chartX(index)},${chartY(point.total)}`)
    .join(" ");
  const chartArea = data.revenueSeries.length
    ? `M ${chartX(0)} ${chartBottom} L ${data.revenueSeries.map((point, index) => `${chartX(index)} ${chartY(point.total)}`).join(" L ")} L ${chartX(data.revenueSeries.length - 1)} ${chartBottom} Z`
    : "";
  const customerTrend = analytics?.customerTrend ?? [];
  const customerChartX = (index: number) => 18 + (index * 464) / Math.max(1, customerTrend.length - 1);
  const maxCustomers = Math.max(1, ...customerTrend.map((point) => point.customers));
  const customerChartY = (value: number) => 120 - (value / maxCustomers) * 94;
  const customerChartPoints = customerTrend
    .map((point, index) => `${customerChartX(index)},${customerChartY(point.customers)}`)
    .join(" ");
  const paymentTotal = analytics?.payments.reduce((total, payment) => total + payment.total, 0) ?? 0;
  let paymentOffset = 0;

  const salesColumns: Column<Summary["recentSales"][number]>[] = [
    { key: "reference", header: "Reference", render: (row) => <Link href={`/sales/${row.id}`} className="font-medium text-brand-700 hover:underline">{row.reference}</Link> },
    { key: "customer", header: "Customer", render: (row) => row.customer?.name ?? "Walk-in" },
    { key: "items", header: "Items", render: (row) => row._count.items },
    { key: "user", header: "Cashier", render: (row) => row.user.name },
    { key: "total", header: "Total", render: (row) => formatCents(row.total) },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <Badge tone={row.status === "COMPLETED" ? "green" : row.status === "HELD" ? "amber" : "red"}>
          {row.status}
        </Badge>
      ),
    },
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
  ];

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[28px] bg-[#101d35] px-6 py-7 text-white shadow-xl shadow-slate-900/10 sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-16 -top-32 h-80 w-80 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-100px] right-[22%] h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-blue-100">
              <CalendarDays className="h-3.5 w-3.5" />
              Business overview <span className="text-white/40">/</span> Today
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Good to see you</h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">Here’s what’s happening across your business today.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/reports"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <BarChart3 className="h-4 w-4" />
              View reports
            </Link>
            <Link
              href="/pos"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 shadow-sm transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Plus className="h-4 w-4" />
              New sale
            </Link>
          </div>
        </div>
      </section>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">Business at a glance</h2>
          <span className="text-xs text-slate-400">Live figures</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard href="/sales" label="Net sales today" value={formatCents(data.today.total)} icon={DollarSign} hint={`${data.today.orders} orders · ${formatCents(data.today.refunds)} refunded`} tone="brand" />
          <StatCard href="/sales" label="All-time net sales" value={formatCents(data.totals.total)} icon={TrendingUp} hint={`${data.totals.orders} completed orders`} tone="emerald" />
          <StatCard href="/customers" label="Customers" value={String(data.counts.customers)} icon={Users} hint="View customer directory" tone="purple" />
          <StatCard href="/products" label="Active products" value={String(data.counts.activeProducts)} icon={Package} hint={`${data.counts.products} products in catalog`} tone="brand" />
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">Inventory health</h2>
          <Link href="/inventory" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800">
            Open inventory <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard href="/inventory" label="Low stock alerts" value={String(data.counts.lowStock)} icon={AlertTriangle} tone="amber" hint="Items at or below reorder level" />
          <StatCard href="/inventory" label="Units in stock" value={String(Math.round(data.inventory.units))} icon={Boxes} tone="brand" hint="Across tracked inventory" />
          <StatCard href="/inventory" label="Stock valuation" value={formatCents(data.inventory.costValue)} icon={Wallet} tone="purple" hint={`${formatCents(data.inventory.retailValue)} retail value`} />
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6">
          <div>
            <div className="mb-1 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <TrendingUp className="h-4 w-4" />
              </span>
              <h2 className="text-base font-semibold tracking-tight text-slate-900">Revenue overview</h2>
            </div>
            <p className="pl-10 text-sm text-slate-500">Completed sales less refunds for the selected period</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={revenuePeriod}
              onChange={(event) => setRevenuePeriod(event.target.value as AnalyticsPeriod)}
              aria-label="Select revenue chart period"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="7d">Daily · 7 days</option>
              <option value="30d">Daily · 30 days</option>
              <option value="12m">Monthly · 12 months</option>
            </select>
            <Link
              href="/reports"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Full analytics
            </Link>
          </div>
        </div>
        <div className="p-4 sm:px-6 sm:py-5">
          {data.revenueSeries.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center text-center">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <ShoppingCart className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-slate-700">No sales recorded this week</p>
              <p className="mt-1 text-xs text-slate-400">Your revenue trend will appear here after your first sale.</p>
            </div>
          ) : (
            <>
              <div className="mb-3 flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                Sales
                <span className="text-slate-300">·</span>
                <span>{revenuePeriod === "12m" ? "Last 12 months" : `Last ${revenuePeriod === "30d" ? "30" : "7"} days`}</span>
              </div>
              <div className="overflow-x-auto">
                <svg
                  viewBox="0 0 900 252"
                  className="h-[230px] min-w-[620px] w-full overflow-visible"
                  role="img"
                  aria-label="Net sales for the selected revenue period"
                >
                  <defs>
                    <linearGradient id="dashboardRevenueFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#5ee7ff" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="#5ee7ff" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0, 1, 2, 3].map((step) => {
                    const y = chartTop + ((chartBottom - chartTop) * step) / 3;
                    return <line key={step} x1={chartLeft} x2={chartRight} y1={y} y2={y} stroke="#ffffff" strokeOpacity="0.08" strokeDasharray="4 6" />;
                  })}
                  {data.revenueSeries.map((point, index) => {
                    const barWidth = Math.min(34, 560 / Math.max(data.revenueSeries.length, 1));
                    const barX = chartX(index) - barWidth / 2;
                    const barY = chartY(point.grossSales);
                    return (
                      <rect
                        key={`sales-${point.date}`}
                        x={barX}
                        y={barY}
                        width={barWidth}
                        height={Math.max(0, chartBottom - barY)}
                        rx="4"
                        fill="#31c9de"
                        fillOpacity="0.78"
                      >
                        <title>{`${point.date} · Sales: ${formatCents(point.grossSales)} · ${point.orders} orders`}</title>
                      </rect>
                    );
                  })}
                  {data.revenueSeries.length > 1 && <path d={chartArea} fill="url(#dashboardRevenueFill)" />}
                  {data.revenueSeries.length > 1 && (
                    <polyline points={chartLine} fill="none" stroke="#f071e8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                  {data.revenueSeries.map((point, index) => (
                    <g key={point.date}>
                      <circle cx={chartX(index)} cy={chartY(point.total)} r="7" fill="#f071e8" fillOpacity="0.12" />
                      <circle cx={chartX(index)} cy={chartY(point.total)} r="3" fill="#241c4c" stroke="#f071e8" strokeWidth="2">
                        <title>{`${point.date} · Net: ${formatCents(point.total)} · Refunds: ${formatCents(point.refunds)} · ${point.orders} orders`}</title>
                      </circle>
                      <text x={chartX(index)} y="232" textAnchor="middle" fill="#a99ecb" fontSize="11">
                        {revenuePeriod === "12m" ? point.date.slice(0, 7) : point.date.slice(5)}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-cyan-400" /> Gross sales</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-[2px] w-3 rounded bg-fuchsia-400" /> Net sales</span>
                  <span className="text-slate-500">Hover for sales, refunds and orders.</span>
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  Period net <span className="ml-1 text-base text-slate-950">{formatCents(data.revenueSeries.reduce((sum, point) => sum + point.total, 0))}</span>
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Customers &amp; payments</h2>
            <p className="mt-1 text-xs text-slate-400">Database insights for the selected period</p>
          </div>
          <select
            value={analyticsPeriod}
            onChange={(event) => setAnalyticsPeriod(event.target.value as AnalyticsPeriod)}
            aria-label="Select customer and payment analytics period"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="12m">Last 12 months</option>
          </select>
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader title="Customers" description="New customer registrations and visit insights" />
            {analyticsError ? (
              <CardBody><p role="alert" className="text-sm text-red-600">{analyticsError}</p></CardBody>
            ) : analyticsLoading || !analytics ? (
              <CardBody><p className="py-12 text-center text-sm text-slate-400">Loading customer analytics…</p></CardBody>
            ) : (
              <CardBody className="pt-3">
                {customerTrend.some((point) => point.customers > 0) ? (
                  <div className="overflow-x-auto">
                    <svg viewBox="0 0 500 155" className="h-36 min-w-[420px] w-full" role="img" aria-label="New customer registrations over the selected period">
                      <defs>
                        <linearGradient id="customerTrendFill" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.25" />
                          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      {[0, 1, 2, 3].map((step) => {
                        const y = 22 + step * 31;
                        return <line key={step} x1="18" x2="482" y1={y} y2={y} stroke="#b8aed0" strokeOpacity="0.2" strokeDasharray="3 5" />;
                      })}
                      {customerTrend.length > 1 && (
                        <path
                          d={`M ${customerChartX(0)} 120 L ${customerTrend.map((point, index) => `${customerChartX(index)} ${customerChartY(point.customers)}`).join(" L ")} L ${customerChartX(customerTrend.length - 1)} 120 Z`}
                          fill="url(#customerTrendFill)"
                        />
                      )}
                      {customerTrend.length > 1 && (
                        <polyline points={customerChartPoints} fill="none" stroke="#9b72ff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      )}
                      {customerTrend.map((point, index) => (
                        <g key={point.date}>
                          <circle cx={customerChartX(index)} cy={customerChartY(point.customers)} r="4" fill="#211a46" stroke="#a98aff" strokeWidth="2">
                            <title>{`${point.date}: ${point.customers} new customers`}</title>
                          </circle>
                          {index % Math.max(1, Math.ceil(customerTrend.length / 6)) === 0 && (
                            <text x={customerChartX(index)} y="145" textAnchor="middle" fill="#a99ecb" fontSize="9">
                              {analyticsPeriod === "12m" ? point.date.slice(5) : point.date.slice(5)}
                            </text>
                          )}
                        </g>
                      ))}
                    </svg>
                  </div>
                ) : (
                  <p className="py-10 text-center text-sm text-slate-400">No new customer registrations in this period.</p>
                )}
                <div className="mt-2 space-y-2 border-t border-slate-100 pt-3">
                  {[
                    ["Total customers", analytics.totalCustomers.toLocaleString()],
                    ["New customers", customerTrend.reduce((sum, point) => sum + point.customers, 0).toLocaleString()],
                    ["Returning customers", analytics.customerSales.returningCustomers.toLocaleString()],
                    ["Avg. visits per active customer", analytics.customerSales.averageVisits.toFixed(1)],
                    ["Avg. spend per customer sale", formatCents(analytics.customerSales.averageSpendPerVisit)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-600">{label}</span>
                      <span className="font-semibold text-slate-800">{value}</span>
                    </div>
                  ))}
                </div>
              </CardBody>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Payment types" description="Recorded sales payments by method" />
            {analyticsError ? (
              <CardBody><p role="alert" className="text-sm text-red-600">{analyticsError}</p></CardBody>
            ) : analyticsLoading || !analytics ? (
              <CardBody><p className="py-12 text-center text-sm text-slate-400">Loading payment analytics…</p></CardBody>
            ) : paymentTotal > 0 ? (
              <CardBody className="flex flex-col items-center">
                <div className="relative h-56 w-56 max-w-full">
                  <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" role="img" aria-label="Sales payment totals by payment method">
                    <circle cx="100" cy="100" r="70" fill="none" stroke="#312852" strokeWidth="28" />
                    {analytics.payments.map((payment, index) => {
                      const share = (payment.total / paymentTotal) * 100;
                      const offset = paymentOffset;
                      paymentOffset += share;
                      return (
                        <circle
                          key={payment.method}
                          cx="100"
                          cy="100"
                          r="70"
                          fill="none"
                          stroke={paymentColors[index % paymentColors.length]}
                          strokeWidth="28"
                          strokeDasharray={`${share} ${100 - share}`}
                          strokeDashoffset={-offset}
                          pathLength="100"
                          className="transition-opacity hover:opacity-75"
                        >
                          <title>{`${paymentMethodLabel(payment.method)}: ${formatCents(payment.total)} (${(share).toFixed(1)}%)`}</title>
                        </circle>
                      );
                    })}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Payments</span>
                    <span className="mt-1 text-xl font-semibold text-slate-900">{formatCents(paymentTotal)}</span>
                  </div>
                </div>
                <div className="mt-3 grid w-full grid-cols-2 gap-x-4 gap-y-3">
                  {analytics.payments.map((payment, index) => (
                    <div key={payment.method} className="flex min-w-0 items-start gap-2">
                      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: paymentColors[index % paymentColors.length] }} />
                      <span className="min-w-0">
                        <span className="block truncate text-xs text-slate-500">{paymentMethodLabel(payment.method)}</span>
                        <span className="block text-xs font-semibold text-slate-800">{formatCents(payment.total)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </CardBody>
            ) : (
              <CardBody className="flex min-h-[340px] flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-600">No payments recorded in this period</p>
                <p className="mt-1 text-xs text-slate-400">Payment method breakdown will appear after sales are recorded.</p>
              </CardBody>
            )}
          </Card>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Customer credit overview</h2>
            <p className="mt-1 text-xs text-slate-400">Live credit sales, collected payments, and outstanding dues</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
            <label className="text-[11px] text-slate-500">From
              <input type="date" value={creditFrom} onChange={(event) => setCreditFrom(event.target.value)} className="mt-1 block h-9 rounded-lg border border-slate-200 px-2 text-xs" />
            </label>
            <label className="text-[11px] text-slate-500">To
              <input type="date" value={creditTo} onChange={(event) => setCreditTo(event.target.value)} className="mt-1 block h-9 rounded-lg border border-slate-200 px-2 text-xs" />
            </label>
            <select value={creditGroupBy} onChange={(event) => setCreditGroupBy(event.target.value as CreditReport["groupBy"])} aria-label="Group credit graph by" className="col-span-2 h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs sm:col-span-1">
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
            </select>
          </div>
        </div>
        {creditReport.error ? (
          <Card><CardBody><p role="alert" className="text-sm text-red-600">{creditReport.error}</p></CardBody></Card>
        ) : creditReport.loading || !creditReport.data ? (
          <Card><CardBody><p className="py-8 text-center text-sm text-slate-400">Loading credit analytics…</p></CardBody></Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <StatCard href="/credit" label="Credit sales" value={formatCents(creditReport.data.totals.creditSales)} icon={Wallet} tone="brand" hint="For selected date range" />
              <StatCard href="/credit" label="Outstanding balance" value={formatCents(creditReport.data.totals.outstanding)} icon={DollarSign} tone="purple" hint="Current unpaid credit" />
              <StatCard href="/credit" label="Payments collected" value={formatCents(creditReport.data.totals.paymentsCollected)} icon={TrendingUp} tone="emerald" hint="Received in selected range" />
              <StatCard href="/credit?overdue=true" label="Overdue payments" value={formatCents(creditReport.data.totals.overdue)} icon={AlertTriangle} tone="amber" hint="Past due and still unpaid" />
            </div>
            <Card className="overflow-hidden">
              <CardHeader title="Credit sales & collections" description={`${creditReport.data.series.length} ${creditReport.data.groupBy} periods · hover bars for exact amounts`} action={<Link href="/credit" className="text-xs font-semibold text-brand-700 hover:underline">Manage credit</Link>} />
              {creditReport.data.series.length === 0 ? (
                <CardBody><p className="py-8 text-center text-sm text-slate-400">No dates in this report range.</p></CardBody>
              ) : (
                <CardBody>
                  <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-cyan-400" /> Credit sales</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-fuchsia-500" /> Payments collected</span>
                  </div>
                  {(() => {
                    const points = creditReport.data!.series;
                    const maxValue = Math.max(1, ...points.flatMap((point) => [point.creditSales, point.paymentsCollected]));
                    const stepWidth = 840 / Math.max(1, points.length);
                    const barWidth = Math.min(16, stepWidth * 0.32);
                    const chartY = (value: number) => 195 - (value / maxValue) * 165;
                    return (
                      <div className="overflow-x-auto">
                        <svg viewBox={`0 0 ${Math.max(860, points.length * 32)} 240`} className="h-56 min-w-[640px] w-full" role="img" aria-label="Credit sales and payments collected over time">
                          {[0, 1, 2, 3].map((step) => {
                            const y = 30 + step * 55;
                            return <line key={step} x1="18" x2={Math.max(842, points.length * 32 - 18)} y1={y} y2={y} stroke="#9b91b8" strokeOpacity="0.18" strokeDasharray="4 5" />;
                          })}
                          {points.map((point, index) => {
                            const center = 24 + index * stepWidth + stepWidth / 2;
                            const creditY = chartY(point.creditSales);
                            const collectedY = chartY(point.paymentsCollected);
                            const labelEvery = Math.max(1, Math.ceil(points.length / 10));
                            return (
                              <g key={point.date}>
                                <rect x={center - barWidth - 1} y={creditY} width={barWidth} height={195 - creditY} rx="3" fill="#38c8df">
                                  <title>{`${point.date} · Credit sales ${formatCents(point.creditSales)}`}</title>
                                </rect>
                                <rect x={center + 1} y={collectedY} width={barWidth} height={195 - collectedY} rx="3" fill="#d946ef">
                                  <title>{`${point.date} · Payments collected ${formatCents(point.paymentsCollected)}`}</title>
                                </rect>
                                {(index % labelEvery === 0 || index === points.length - 1) && (
                                  <text x={center} y="220" textAnchor="middle" fill="#a99ecb" fontSize="10">{point.date}</text>
                                )}
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    );
                  })()}
                </CardBody>
              )}
            </Card>
          </>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5">
        <Card className="overflow-hidden">
          <CardHeader
            title="Recent sales"
            description="The latest activity from your checkout"
            action={<Link href="/sales" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800">View all <ArrowRight className="h-3.5 w-3.5" /></Link>}
          />
          <DataTable
            columns={salesColumns}
            rows={data.recentSales}
            rowKey={(row) => row.id}
            emptyTitle="No sales yet"
            emptyDescription="Completed sales will appear here."
          />
        </Card>
      </div>
    </div>
  );
}
