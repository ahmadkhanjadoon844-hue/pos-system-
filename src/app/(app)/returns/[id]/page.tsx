"use client";

import { use } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { useFetch } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { cashRefundAfterCredit } from "@/lib/credit";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingState, PageHeader } from "@/components/ui";

interface ReturnReceipt {
  id: string;
  reference: string;
  reason: string | null;
  total: number;
  creditApplied: number;
  refundMethod: string;
  status: string;
  createdAt: string;
  sale: { id: string; reference: string; customer: { name: string; phone: string | null } | null };
  branch: { name: string; address: string | null; phone: string | null; logoUrl: string | null };
  user: { name: string };
  items: {
    id: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    restock: boolean;
    saleItem: { name: string; sku: string } | null;
    variant: { sku: string; product: { name: string } };
  }[];
}

export default function ReturnReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error } = useFetch<ReturnReceipt>(`/api/returns/${id}`);

  if (loading) return <LoadingState label="Loading return receipt…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  return (
    <div className="return-receipt thermal-receipt mx-auto max-w-3xl space-y-4">
      <div className="print:hidden">
        <PageHeader
          title="Return receipt"
          description={data.reference}
          action={
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print receipt
            </Button>
          }
        />
      </div>
      {data.branch.logoUrl && (
        <div className="flex justify-center">
          <img src={data.branch.logoUrl} alt={`${data.branch.name} logo`} className="max-h-20 max-w-48 object-contain" />
        </div>
      )}
      <Card>
        <CardHeader
          title={data.branch.name}
          description={[data.branch.address, data.branch.phone].filter(Boolean).join(" · ") || "Return & refund"}
          action={<Badge tone={data.status === "COMPLETED" ? "green" : "gray"}>{data.status}</Badge>}
        />
        <CardBody className="space-y-5">
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div><p className="text-slate-500">Return reference</p><p className="font-semibold">{data.reference}</p></div>
            <div><p className="text-slate-500">Date</p><p>{formatDateTime(data.createdAt)}</p></div>
            <div><p className="text-slate-500">Original invoice</p><Link className="text-brand-700 hover:underline print:text-slate-900" href={`/sales/${data.sale.id}`}>{data.sale.reference}</Link></div>
            <div><p className="text-slate-500">Customer</p><p>{data.sale.customer?.name ?? "Walk-in"}{data.sale.customer?.phone ? ` · ${data.sale.customer.phone}` : ""}</p></div>
            <div><p className="text-slate-500">Processed by</p><p>{data.user.name}</p></div>
            <div><p className="text-slate-500">Refund method</p><p>{cashRefundAfterCredit(data.total, data.creditApplied) > 0 ? data.refundMethod : "Applied to credit balance"}</p></div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-y border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-3">Returned item</th><th className="py-3 text-right">Qty</th><th className="py-3 text-right">Unit value</th><th className="py-3 text-right">Return value</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3"><p className="font-medium">{item.saleItem?.name ?? item.variant.product.name}</p><p className="text-xs text-slate-500">{item.saleItem?.sku ?? item.variant.sku}</p></td>
                    <td className="py-3 text-right">{item.quantity}</td>
                    <td className="py-3 text-right">{formatCents(item.unitPrice)}</td>
                    <td className="py-3 text-right font-medium">{formatCents(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.reason && <div className="text-sm"><p className="text-slate-500">Reason</p><p>{data.reason}</p></div>}
          <div className="space-y-2 border-t border-slate-200 pt-4 text-sm">
            <div className="flex justify-between"><span>Returned value</span><span>{formatCents(data.total)}</span></div>
            {data.creditApplied > 0 && (
              <div className="flex justify-between"><span>Applied to customer balance</span><span>{formatCents(data.creditApplied)}</span></div>
            )}
            <div className="flex justify-between text-lg font-semibold">
              <span>Refunded to customer</span>
              <span className="text-red-700">-{formatCents(cashRefundAfterCredit(data.total, data.creditApplied))}</span>
            </div>
          </div>
          <p className="text-center text-xs text-slate-500">This receipt confirms the returned value, amount applied to credit, and refund recorded.</p>
          <div className="print:hidden">
            <Link href="/returns" className="text-sm text-brand-700 hover:underline">Back to returns</Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
