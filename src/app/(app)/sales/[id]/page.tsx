"use client";

import { use, useState } from "react";
import Link from "next/link";
import { api, ApiClientError } from "@/lib/client";
import { useFetch } from "@/lib/hooks";
import { createRequestId } from "@/lib/request-id";
import { formatCents, toCents } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/constants";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingState, Modal, PageHeader, Select } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { formatDateTime } from "@/lib/format";
import { Printer, Undo2, CreditCard } from "lucide-react";

interface SaleDetail {
  id: string;
  reference: string;
  status: string;
  syncReviewRequired: boolean;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
  paidTotal: number;
  changeDue: number;
  notes: string | null;
  createdAt: string;
  customer: { id: string; name: string; phone: string | null } | null;
  branch: { name: string };
  user: { name: string };
  items: {
    id: string;
    name: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    taxAmount: number;
    lineTotal: number;
    returnItems: { quantity: number }[];
  }[];
  payments: { id: string; method: string; amount: number; reference: string | null }[];
  returns: { id: string; reference: string; total: number; createdAt: string; items: { quantity: number }[] }[];
}

export default function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<SaleDetail>(`/api/sales/${id}`);

  const [payOpen, setPayOpen] = useState(false);
  const [payments, setPayments] = useState<{ method: string; amount: string }[]>([{ method: "CASH", amount: "" }]);
  const [saving, setSaving] = useState(false);

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<string, string>>({});
  const [refundMethod, setRefundMethod] = useState("CASH");
  const [reason, setReason] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnRequestId, setReturnRequestId] = useState<string | null>(null);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  const isHeld = data.status === "HELD";

  async function completeHeld() {
    const parsed = payments
      .map((payment) => ({ method: payment.method, amount: dollarsToCents(payment.amount) }))
      .filter((payment) => payment.amount > 0);
    setSaving(true);
    try {
      await api.patch(`/api/sales/${id}`, { payments: parsed });
      toast("Sale completed", "success");
      setPayOpen(false);
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to complete sale", "error");
    } finally {
      setSaving(false);
    }
  }

  async function submitReturn() {
    const items = Object.entries(returnQty)
      .map(([saleItemId, value]) => ({ saleItemId, quantity: Number(value) || 0, restock: true }))
      .filter((item) => item.quantity > 0);
    if (items.length === 0) {
      toast("Select at least one item quantity to return", "error");
      return;
    }
    const clientRequestId = returnRequestId ?? createRequestId();
    setReturnRequestId(clientRequestId);
    setReturning(true);
    try {
      await api.post("/api/returns", { clientRequestId, saleId: id, items, refundMethod, reason: reason || null });
      toast("Return processed", "success");
      setReturnOpen(false);
      setReturnQty({});
      setReason("");
      setReturnRequestId(null);
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to process return", "error");
    } finally {
      setReturning(false);
    }
  }

  function dollarsToCents(value: string): number {
    try {
      return value ? toCents(value) : 0;
    } catch {
      return 0;
    }
  }

  const canReturn = data.status === "COMPLETED" || data.status === "PARTIALLY_REFUNDED";

  return (
    <div className="space-y-4">
      <PageHeader
        title={data.reference}
        description={`${data.branch.name} · ${formatDateTime(data.createdAt)}`}
        action={
          <div className="flex gap-2">
            {isHeld && (
              <Button onClick={() => setPayOpen(true)}>
                <CreditCard className="h-4 w-4" /> Complete Payment
              </Button>
            )}
            {canReturn && (
              <Button variant="secondary" onClick={() => setReturnOpen(true)}>
                <Undo2 className="h-4 w-4" /> Create Return
              </Button>
            )}
            <Link href={`/sales/${data.id}/receipt`} target="_blank">
              <Button variant="secondary"><Printer className="h-4 w-4" /> Receipt</Button>
            </Link>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={data.status === "COMPLETED" ? "green" : data.status === "HELD" ? "amber" : "purple"}>{data.status}</Badge>
        {data.syncReviewRequired && (
          <Badge tone="amber">Offline sale · review stock</Badge>
        )}
        <span className="text-sm text-slate-500">Customer: {data.customer?.name ?? "Walk-in"}</span>
        <span className="text-sm text-slate-500">Cashier: {data.user.name}</span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Disc</th>
                  <th className="px-4 py-3 text-right">Tax</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Returned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => {
                  const returned = item.returnItems.reduce((sum, r) => sum + r.quantity, 0);
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3"><p className="font-medium text-slate-800">{item.name}</p><p className="text-xs text-slate-400">{item.sku}</p></td>
                      <td className="px-4 py-3 text-right">{item.quantity}</td>
                      <td className="px-4 py-3 text-right">{formatCents(item.unitPrice)}</td>
                      <td className="px-4 py-3 text-right">{formatCents(item.discount)}</td>
                      <td className="px-4 py-3 text-right">{formatCents(item.taxAmount)}</td>
                      <td className="px-4 py-3 text-right font-medium">{formatCents(item.lineTotal)}</td>
                      <td className="px-4 py-3 text-right">{returned || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Totals" />
            <CardBody className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatCents(data.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Discount</span><span>-{formatCents(data.discountTotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{formatCents(data.taxTotal)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold"><span>Total</span><span>{formatCents(data.total)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Paid</span><span>{formatCents(data.paidTotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Change</span><span>{formatCents(data.changeDue)}</span></div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Payments" />
            <CardBody className="space-y-2 text-sm">
              {data.payments.length === 0 && <p className="text-slate-500">No payments recorded.</p>}
              {data.payments.map((payment) => (
                <div key={payment.id} className="flex justify-between">
                  <span className="text-slate-500">{payment.method}{payment.reference ? ` (${payment.reference})` : ""}</span>
                  <span>{formatCents(payment.amount)}</span>
                </div>
              ))}
            </CardBody>
          </Card>

          {data.returns.length > 0 && (
            <Card>
              <CardHeader title="Returns" />
              <CardBody className="space-y-2 text-sm">
                {data.returns.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span className="text-slate-500">{item.reference}</span>
                    <span>-{formatCents(item.total)}</span>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      {/* Complete held sale */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Complete payment"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(false)} disabled={saving}>Cancel</Button>
            <Button variant="success" onClick={completeHeld} loading={saving}>Complete Sale</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Amount due: <span className="font-semibold">{formatCents(data.total)}</span></p>
          {payments.map((payment, index) => (
            <div key={index} className="grid grid-cols-[120px_1fr_auto] gap-2">
              <Select value={payment.method} onChange={(e) => setPayments((prev) => prev.map((p, i) => i === index ? { ...p, method: e.target.value } : p))}>
                {PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </Select>
              <Input value={payment.amount} onChange={(e) => setPayments((prev) => prev.map((p, i) => i === index ? { ...p, amount: e.target.value } : p))} placeholder="Amount" inputMode="decimal" />
              <Button variant="secondary" onClick={() => setPayments((prev) => prev.filter((_, i) => i !== index))} disabled={payments.length <= 1}>Remove</Button>
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setPayments((prev) => [...prev, { method: "CARD", amount: "" }])}>Add payment</Button>
        </div>
      </Modal>

      {/* Create return */}
      <Modal
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title="Create return"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReturnOpen(false)} disabled={returning}>Cancel</Button>
            <Button variant="danger" onClick={submitReturn} loading={returning}>Process Refund</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {data.items.map((item) => {
              const returned = item.returnItems.reduce((sum, r) => sum + r.quantity, 0);
              const remaining = item.quantity - returned;
              return (
                <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{item.name}</p>
                    <p className="text-xs text-slate-400">Purchased {item.quantity} · returnable {remaining}</p>
                  </div>
                  <Input
                    className="w-24"
                    value={returnQty[item.id] ?? ""}
                    onChange={(e) => {
                      setReturnRequestId(null);
                      setReturnQty((prev) => ({ ...prev, [item.id]: e.target.value }));
                    }}
                    placeholder="0"
                    inputMode="decimal"
                    disabled={remaining <= 0}
                  />
                </div>
              );
            })}
          </div>
          <Field label="Refund method">
            <Select value={refundMethod} onChange={(e) => { setReturnRequestId(null); setRefundMethod(e.target.value); }}>
              <option value="CASH">CASH</option>
              <option value="CARD">CARD</option>
            </Select>
          </Field>
          <Field label="Reason">
            <Input value={reason} onChange={(e) => { setReturnRequestId(null); setReason(e.target.value); }} placeholder="Optional reason" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
