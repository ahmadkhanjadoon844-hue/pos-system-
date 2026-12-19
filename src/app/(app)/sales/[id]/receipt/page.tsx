"use client";

import { use } from "react";
import Link from "next/link";
import { useFetch } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Button, ErrorState, LoadingState } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { Printer, ArrowLeft } from "lucide-react";

interface Receipt {
  reference: string;
  date: string;
  status: string;
  branch: { name: string; address: string | null; phone: string | null; logoUrl: string | null };
  cashier: string;
  customer: { name: string; phone: string | null; email: string | null } | null;
  items: { name: string; sku: string; quantity: number; unitPrice: number; discount: number; taxAmount: number; lineTotal: number }[];
  payments: { method: string; amount: number; reference: string | null }[];
  totals: { subtotal: number; discountTotal: number; taxTotal: number; total: number; paidTotal: number; changeDue: number; balanceDue: number };
  creditDueAt: string | null;
}

export default function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error } = useFetch<Receipt>(`/api/sales/${id}/receipt`);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  return (
    <div className="mx-auto max-w-sm">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link href={`/sales/${id}`}>
          <Button variant="secondary" size="sm"><ArrowLeft className="h-4 w-4" /> Back</Button>
        </Link>
        <Button size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>

      <div className="thermal-receipt rounded-xl border border-slate-200 bg-white p-6 font-mono text-xs text-slate-800">
        <div className="text-center">
          {data.branch.logoUrl && (
            <img src={data.branch.logoUrl} alt={`${data.branch.name} logo`} className="mx-auto mb-2 max-h-20 max-w-[58mm] object-contain" />
          )}
          <p className="text-base font-bold">{data.branch.name}</p>
          {data.branch.address && <p>{data.branch.address}</p>}
          {data.branch.phone && <p>{data.branch.phone}</p>}
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />

        <div className="space-y-0.5">
          <div className="flex justify-between"><span>Receipt</span><span>{data.reference}</span></div>
          <div className="flex justify-between"><span>Date</span><span>{formatDateTime(data.date)}</span></div>
          <div className="flex justify-between"><span>Cashier</span><span>{data.cashier}</span></div>
          <div className="flex justify-between"><span>Customer</span><span>{data.customer?.name ?? "Walk-in"}</span></div>
          <div className="flex justify-between"><span>Status</span><span>{data.status}</span></div>
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />

        <table className="w-full">
          <thead>
            <tr className="text-left">
              <th className="pb-1">Item</th>
              <th className="pb-1 text-right">Qty</th>
              <th className="pb-1 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((item, index) => (
              <tr key={index}>
                <td className="pr-2 align-top">
                  {item.name}
                  <br />
                  <span className="text-slate-400">{item.sku}</span>
                </td>
                <td className="align-top text-right">{item.quantity}</td>
                <td className="align-top text-right">{formatCents(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="my-3 border-t border-dashed border-slate-400" />

        <div className="space-y-0.5">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatCents(data.totals.subtotal)}</span></div>
          <div className="flex justify-between"><span>Discount</span><span>-{formatCents(data.totals.discountTotal)}</span></div>
          <div className="flex justify-between"><span>Tax</span><span>{formatCents(data.totals.taxTotal)}</span></div>
          <div className="flex justify-between text-sm font-bold"><span>TOTAL</span><span>{formatCents(data.totals.total)}</span></div>
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />

        <div className="space-y-0.5">
          {data.payments.map((payment, index) => (
            <div key={index} className="flex justify-between"><span>{payment.method}</span><span>{formatCents(payment.amount)}</span></div>
          ))}
          <div className="flex justify-between"><span>Paid</span><span>{formatCents(data.totals.paidTotal)}</span></div>
          {data.totals.balanceDue > 0 ? (
            <>
              <div className="flex justify-between font-bold"><span>BALANCE DUE</span><span>{formatCents(data.totals.balanceDue)}</span></div>
              {data.creditDueAt && <div className="flex justify-between"><span>Due date</span><span>{formatDateTime(data.creditDueAt)}</span></div>}
            </>
          ) : (
            <div className="flex justify-between"><span>Change</span><span>{formatCents(data.totals.changeDue)}</span></div>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />
        <p className="text-center">Thank you for your business!</p>
      </div>
    </div>
  );
}
