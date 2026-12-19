"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/constants";
import { orderStatusLabel } from "@/lib/orders";
import { useFetch } from "@/lib/hooks";
import { api, ApiClientError } from "@/lib/client";
import { formatCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingState, PageHeader, Select } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ArrowLeft, ArrowUpRight, Clock3, PackageCheck, Printer } from "lucide-react";

interface OrderDetail {
  id: string;
  reference: string;
  fulfillmentStatus: OrderStatus;
  status: string;
  createdAt: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
  paidTotal: number;
  changeDue: number;
  notes: string | null;
  customer: { name: string; phone: string | null; email: string | null; address: string | null } | null;
  branch: { name: string; address: string | null; phone: string | null };
  user: { name: string };
  items: { id: string; name: string; sku: string; quantity: number; unitPrice: number; lineTotal: number }[];
  payments: { id: string; method: string; amount: number; reference: string | null; createdAt: string }[];
  orderStatusHistory: {
    id: string;
    fromStatus: string | null;
    toStatus: OrderStatus;
    createdAt: string;
    user: { name: string };
  }[];
}

function statusTone(status: OrderStatus) {
  if (status === "COMPLETED" || status === "DELIVERED") return "green" as const;
  if (status === "CANCELLED") return "red" as const;
  if (status === "PENDING") return "amber" as const;
  if (status === "OUT_FOR_DELIVERY") return "purple" as const;
  return "blue" as const;
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<OrderDetail>(`/api/orders/${id}`);
  const { data: permissions } = useFetch<{ user: { permissions: string[] } }>("/api/auth/me");
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const canUpdate = Boolean(permissions?.user.permissions.includes("orders.update"));

  async function saveStatus() {
    if (!data || !status) return;
    setSaving(true);
    try {
      await api.patch(`/api/orders/${id}`, { status });
      toast("Order status updated", "success");
      setStatus(null);
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Could not update order status", "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;
  const currentStatus = status ?? data.fulfillmentStatus;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Order ${data.reference}`}
        description={`${data.branch.name} · Placed ${formatDateTime(data.createdAt)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/orders"><Button variant="secondary"><ArrowLeft className="h-4 w-4" /> Orders</Button></Link>
            <Link href={`/sales/${id}`}><Button variant="secondary"><ArrowUpRight className="h-4 w-4" /> Sale details</Button></Link>
            <Link href={`/sales/${id}/receipt`} target="_blank"><Button variant="secondary"><Printer className="h-4 w-4" /> Invoice</Button></Link>
          </div>
        }
      />

      <Card>
        <CardHeader
          title="Fulfillment status"
          description="Changing the order status does not change payment, inventory, or refund records."
          action={<Badge tone={statusTone(data.fulfillmentStatus)}>{orderStatusLabel(data.fulfillmentStatus)}</Badge>}
        />
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {canUpdate ? (
            <>
              <label className="w-full text-sm font-medium text-slate-700 sm:max-w-xs">
                New status
                <Select className="mt-1" value={currentStatus} onChange={(event) => setStatus(event.target.value as OrderStatus)}>
                  {ORDER_STATUSES.map((item) => <option key={item} value={item}>{orderStatusLabel(item)}</option>)}
                </Select>
              </label>
              <Button onClick={saveStatus} loading={saving} disabled={!status || status === data.fulfillmentStatus}>
                <PackageCheck className="h-4 w-4" /> Update status
              </Button>
            </>
          ) : (
            <p className="text-sm text-slate-500">You have view-only order access.</p>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Order items" description={`${data.items.length} line items`} />
            <CardBody className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Unit price</th><th className="py-2 text-right">Total</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3"><p className="font-medium">{item.name}</p><p className="text-xs text-slate-400">{item.sku}</p></td>
                      <td className="py-3 text-right">{item.quantity}</td>
                      <td className="py-3 text-right">{formatCents(item.unitPrice)}</td>
                      <td className="py-3 text-right font-medium">{formatCents(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Order history" description="Status changes with timestamp and staff member" />
            <CardBody>
              {data.orderStatusHistory.length ? (
                <ol className="space-y-4">
                  {[...data.orderStatusHistory].reverse().map((entry) => (
                    <li key={entry.id} className="relative flex gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600"><Clock3 className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {entry.fromStatus ? `${orderStatusLabel(entry.fromStatus as OrderStatus)} → ` : ""}
                          {orderStatusLabel(entry.toStatus)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">{entry.user.name} · {formatDateTime(entry.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-slate-500">No status changes have been recorded.</p>}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Customer" />
            <CardBody className="space-y-2 text-sm">
              <p className="font-semibold">{data.customer?.name ?? "Walk-in customer"}</p>
              {data.customer?.phone && <p className="text-slate-500">{data.customer.phone}</p>}
              {data.customer?.email && <p className="text-slate-500">{data.customer.email}</p>}
              {data.customer?.address && <p className="text-slate-500">{data.customer.address}</p>}
              <p className="pt-2 text-xs text-slate-400">Sold by {data.user.name} · {data.branch.name}</p>
              {data.notes && <p className="border-t border-slate-100 pt-2 text-slate-600">{data.notes}</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Billing summary" />
            <CardBody className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatCents(data.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Discount</span><span>-{formatCents(data.discountTotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{formatCents(data.taxTotal)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold"><span>Total</span><span>{formatCents(data.total)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Paid</span><span>{formatCents(data.paidTotal)}</span></div>
              <div className="pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Payments</p>
                {data.payments.map((payment) => (
                  <div key={payment.id} className="flex justify-between py-1 text-xs">
                    <span>{payment.method} · {formatDateTime(payment.createdAt)}</span><span>{formatCents(payment.amount)}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
