"use client";

import { use } from "react";
import Link from "next/link";
import { useFetch } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { Button, ErrorState, LoadingState } from "@/components/ui";
import { Printer, ArrowLeft } from "lucide-react";

interface PaymentReceipt {
  receiptReference: string;
  invoiceReference: string;
  date: string;
  method: string;
  amount: number;
  externalReference: string | null;
  balanceAfter: number | null;
  customer: { name: string; phone: string | null } | null;
  branch: { name: string; address: string | null; phone: string | null; logoUrl: string | null };
  cashier: string;
}

export default function CreditPaymentReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error } = useFetch<PaymentReceipt>(`/api/credit/payments/${id}/receipt`);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  return (
    <div className="mx-auto max-w-sm">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link href="/credit"><Button variant="secondary" size="sm"><ArrowLeft className="h-4 w-4" /> Back to credit</Button></Link>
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
          <p className="mt-3 text-sm font-bold">CREDIT PAYMENT RECEIPT</p>
        </div>
        <div className="my-3 border-t border-dashed border-slate-400" />
        <div className="space-y-1">
          <div className="flex justify-between gap-2"><span>Receipt</span><span>{data.receiptReference}</span></div>
          <div className="flex justify-between gap-2"><span>Invoice</span><span>{data.invoiceReference}</span></div>
          <div className="flex justify-between gap-2"><span>Date</span><span>{formatDateTime(data.date)}</span></div>
          <div className="flex justify-between gap-2"><span>Customer</span><span>{data.customer?.name ?? "Customer"}</span></div>
          {data.customer?.phone && <div className="flex justify-between gap-2"><span>Phone</span><span>{data.customer.phone}</span></div>}
          <div className="flex justify-between gap-2"><span>Received by</span><span>{data.cashier}</span></div>
        </div>
        <div className="my-3 border-t border-dashed border-slate-400" />
        <div className="space-y-1">
          <div className="flex justify-between"><span>Method</span><span>{data.method}</span></div>
          {data.externalReference && <div className="flex justify-between gap-2"><span>Transaction ref</span><span>{data.externalReference}</span></div>}
          <div className="flex justify-between text-sm font-bold"><span>PAYMENT RECEIVED</span><span>{formatCents(data.amount)}</span></div>
          {data.balanceAfter !== null && <div className="flex justify-between font-bold"><span>REMAINING BALANCE</span><span>{formatCents(data.balanceAfter)}</span></div>}
        </div>
        <div className="my-3 border-t border-dashed border-slate-400" />
        <p className="text-center">Thank you. Keep this receipt for your records.</p>
      </div>
    </div>
  );
}
