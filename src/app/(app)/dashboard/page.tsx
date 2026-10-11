"use client";

import { useFetch } from "@/lib/hooks";
import { Badge, Card, CardBody, CardHeader, LoadingState, ErrorState, PageHeader } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { formatCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import {
  DollarSign,
  ShoppingBag,
  Users,
  Package,
  AlertTriangle,
  Wallet,
  TrendingUp,
} from "lucide-react";

interface Summary {
  today: { total: number; orders: number };
  totals: { total: number; orders: number };
  counts: { customers: number; products: number; activeProducts: number; lowStock: number };
  revenueSeries: { date: string; total: number }[];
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
  recentActivity: {
    id: string;
    action: string;
    entity: string;
    entityId: string | null;
    userEmail: string | null;
    createdAt: string;
  }[];
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone = "brand",
  hint,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "brand" | "emerald" | "amber" | "purple";
  hint?: string;
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-600",
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    purple: "bg-purple-50 text-purple-600",
  };
  return (
    <Card>
      <CardBody className="flex items-center gap-4">
        <div className={`flex h-11 w-11 items-center justify-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-slate-500">{label}</p>
          <p className="truncate text-xl font-semibold text-slate-900">{value}</p>
          {hint && <p className="text-xs text-slate-400">{hint}</p>}
        </div>
      </CardBody>
    </Card>
  );
}

export default function DashboardPage() {
  const { data, loading, error } = useFetch<Summary>("/api/reports/summary");

  if (loading) return <LoadingState label="Loading dashboard…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  const maxRevenue = Math.max(1, ...data.revenueSeries.map((point) => point.total));

  const salesColumns: Column<Summary["recentSales"][number]>[] = [
    { key: "reference", header: "Reference", render: (row) => <span className="font-medium">{row.reference}</span> },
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
      <PageHeader title="Dashboard" description="Live overview of your business" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's Sales" value={formatCents(data.today.total)} icon={DollarSign} hint={`${data.today.orders} orders today`} />
        <StatCard label="Total Sales" value={formatCents(data.totals.total)} icon={TrendingUp} tone="emerald" hint={`${data.totals.orders} completed orders`} />
        <StatCard label="Customers" value={String(data.counts.customers)} icon={Users} tone="purple" />
        <StatCard label="Products" value={String(data.counts.activeProducts)} icon={Package} hint={`${data.counts.products} total`} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Low Stock Alerts" value={String(data.counts.lowStock)} icon={AlertTriangle} tone="amber" hint="At or below reorder level" />
        <StatCard label="Inventory Units" value={String(Math.round(data.inventory.units))} icon={Package} />
        <StatCard label="Stock Cost Value" value={formatCents(data.inventory.costValue)} icon={Wallet} tone="purple" />
        <StatCard label="Stock Retail Value" value={formatCents(data.inventory.retailValue)} icon={Wallet} tone="emerald" />
      </div>

      <Card>
        <CardHeader title="Revenue (last 7 days)" description="Completed sales per day" />
        <CardBody>
          <div className="flex h-48 items-end gap-3">
            {data.revenueSeries.map((point) => (
              <div key={point.date} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t bg-brand-500 transition-all"
                    style={{ height: `${Math.max(4, (point.total / maxRevenue) * 100)}%` }}
                    title={formatCents(point.total)}
                  />
                </div>
                <span className="text-xs text-slate-500">{point.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Recent Sales" />
          <DataTable
            columns={salesColumns}
            rows={data.recentSales}
            rowKey={(row) => row.id}
            emptyTitle="No sales yet"
            emptyDescription="Completed sales will appear here."
          />
        </Card>

        <Card>
          <CardHeader title="Recent Activity" />
          <CardBody className="space-y-3">
            {data.recentActivity.length === 0 && (
              <p className="text-sm text-slate-500">No activity recorded yet.</p>
            )}
            {data.recentActivity.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-700">
                    <span className="font-medium">{entry.action}</span> {entry.entity}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {entry.userEmail ?? "system"} · {formatDateTime(entry.createdAt)}
                  </p>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
