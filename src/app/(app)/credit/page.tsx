"use client";

import { Fragment } from "react";
import Link from "next/link";
import { useState } from "react";
import { useFetch } from "@/lib/hooks";
import { createRequestId } from "@/lib/request-id";
import { formatCents, toCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { PAYMENT_METHODS } from "@/lib/constants";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingState, Modal, PageHeader, Select } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiClientError, api } from "@/lib/client";
import { AlertTriangle, Printer, Search, WalletCards } from "lucide-react";
import type { SessionUser } from "@/types";

interface CreditInvoice {
  id: string;
  reference: string;
  purchaseDate: string;
  dueDate: string;
  total: number;
  paid: number;
  returned: number;
  balance: number;
  overdue: boolean;
  customer: { id: string; name: string; phone: string | null };
  cashier: string;
  itemCount: number;
  payments: {
    id: string;
    method: string;
    amount: number;
    type: string;
    receiptReference: string | null;
    createdAt: string;
  }[];
}

interface CreditList {
  data: CreditInvoice[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  summary: { invoiceCount: number; creditSales: number; paid: number; outstanding: number; overdue: number };
}

export default function CreditPage() {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [includeSettled, setIncludeSettled] = useState(false);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (overdueOnly) params.set("overdue", "true");
  if (includeSettled) params.set("settled", "true");
  params.set("page", String(page));
  const { data, loading, error, reload } = useFetch<CreditList>(`/api/credit?${params.toString()}`);
  const { data: meData } = useFetch<{ user: SessionUser }>("/api/auth/me");
  const canCollect = Boolean(meData?.user.permissions.includes("sales.create"));

  const [selected, setSelected] = useState<CreditInvoice | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [requestId, setRequestId] = useState("");
  const [saving, setSaving] = useState(false);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [collectedPaymentId, setCollectedPaymentId] = useState<string | null>(null);

  function openCollection(invoice: CreditInvoice) {
    setSelected(invoice);
    setPaymentMethod(PAYMENT_METHODS[0]);
    setPaymentAmount((invoice.balance / 100).toFixed(2));
    setPaymentReference("");
    setRequestId(createRequestId());
  }

  async function collectPayment() {
    if (!selected) return;
    let amount: number;
    try {
      amount = toCents(paymentAmount);
    } catch {
      toast("Enter a valid payment amount", "error");
      return;
    }
    if (amount <= 0 || amount > selected.balance) {
      toast("Payment must be greater than zero and no more than the outstanding balance", "error");
      return;
    }
    setSaving(true);
    try {
      const payment = await api.post<{ id: string; receiptReference: string | null }>(
        `/api/credit/${selected.id}/payments`,
        { clientRequestId: requestId, method: paymentMethod, amount, reference: paymentReference || null },
      );
      toast(`Payment received for ${selected.reference}`, "success");
      setSelected(null);
      setRequestId("");
      setCollectedPaymentId(payment.id);
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to collect payment", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customer Credit"
        description="Track customer udhar, outstanding invoices, and collected payments."
      />

      {data && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Metric title="Open invoice totals" value={formatCents(data.summary.creditSales)} />
          <Metric title="Paid on open invoices" value={formatCents(data.summary.paid)} />
          <Metric title="Outstanding" value={formatCents(data.summary.outstanding)} tone="purple" />
          <Metric title="Overdue balance" value={formatCents(data.summary.overdue)} tone="rose" />
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader title={includeSettled ? "Credit invoice history" : "Pending credit invoices"} description="Search by customer name, phone, or invoice number" />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_170px_170px_auto_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Customer, phone, invoice..." className="pl-9" aria-label="Search credit invoices" />
            </label>
            <Field label="From"><Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></Field>
            <Field label="To"><Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-600">
              <input type="checkbox" checked={overdueOnly} onChange={(event) => { setOverdueOnly(event.target.checked); setPage(1); }} />
              Overdue only
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-600">
              <input type="checkbox" checked={includeSettled} onChange={(event) => { setIncludeSettled(event.target.checked); setPage(1); }} />
              Include settled
            </label>
          </div>

          {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : !data || data.data.length === 0 ? (
            <div className="py-12 text-center">
              <WalletCards className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">No pending credit invoices</p>
              <p className="mt-1 text-xs text-slate-400">Credit invoices with an outstanding amount will appear here.</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                      <th className="px-3 py-3">Customer</th>
                      <th className="px-3 py-3">Invoice</th>
                      <th className="px-3 py-3">Purchase date</th>
                      <th className="px-3 py-3 text-right">Total</th>
                      <th className="px-3 py-3 text-right">Paid</th>
                      <th className="px-3 py-3 text-right">Returned</th>
                      <th className="px-3 py-3 text-right">Remaining</th>
                      <th className="px-3 py-3">Due date</th>
                      <th className="px-3 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.data.map((invoice) => (
                      <Fragment key={invoice.id}>
                        <tr className={invoice.overdue ? "bg-rose-50/40" : ""}>
                          <td className="px-3 py-3">
                            <span className="block font-medium text-slate-800">{invoice.customer.name}</span>
                            <span className="text-xs text-slate-400">{invoice.customer.phone ?? "No phone"}</span>
                          </td>
                          <td className="px-3 py-3">
                            <Link href={`/sales/${invoice.id}`} className="font-medium text-brand-700 hover:underline">{invoice.reference}</Link>
                            <span className="block text-xs text-slate-400">{invoice.itemCount} items</span>
                          </td>
                          <td className="px-3 py-3 text-slate-600">{formatDateTime(invoice.purchaseDate)}</td>
                          <td className="px-3 py-3 text-right">{formatCents(invoice.total)}</td>
                          <td className="px-3 py-3 text-right">{formatCents(invoice.paid)}</td>
                          <td className="px-3 py-3 text-right">{formatCents(invoice.returned)}</td>
                          <td className="px-3 py-3 text-right font-semibold text-slate-900">{formatCents(invoice.balance)}</td>
                          <td className="px-3 py-3">
                            <span className="flex items-center gap-1.5">
                              {invoice.overdue && <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />}
                              <span className={invoice.overdue ? "text-rose-600" : "text-slate-600"}>{formatDateTime(invoice.dueDate)}</span>
                            </span>
                            {invoice.overdue && <Badge tone="red">Overdue</Badge>}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5">
                              {invoice.balance > 0 ? (
                                canCollect && <Button size="sm" onClick={() => openCollection(invoice)}>Collect</Button>
                              ) : <Badge tone="green">Settled</Badge>}
                              <Button size="sm" variant="secondary" onClick={() => setHistoryId(historyId === invoice.id ? null : invoice.id)}>
                                History
                              </Button>
                              <Link href={`/sales/${invoice.id}/receipt`} target="_blank" aria-label="Print credit invoice receipt" className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50">
                                <Printer className="h-4 w-4" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                        {historyId === invoice.id && (
                          <tr key={`${invoice.id}-history`}>
                            <td colSpan={9} className="bg-slate-50/70 px-5 py-4">
                              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Payment history · balance {formatCents(invoice.balance)}</p>
                              {invoice.payments.length ? (
                                <div className="space-y-2">
                                  {invoice.payments.map((payment) => (
                                    <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span>{formatDateTime(payment.createdAt)} · {payment.method} · {payment.type.replaceAll("_", " ").toLowerCase()}</span>
                                      <span className="flex items-center gap-3 font-semibold">
                                        {formatCents(payment.amount)}
                                        {payment.receiptReference && (
                                          <Link href={`/credit/payments/${payment.id}/receipt`} target="_blank" className="text-brand-700 hover:underline">
                                            {payment.receiptReference} · Receipt
                                          </Link>
                                        )}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : <p className="text-xs text-slate-400">No payments have been collected yet.</p>}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>{data.total} pending invoices · page {data.page} of {data.totalPages}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
                  <Button size="sm" variant="secondary" disabled={page >= data.totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => { if (!saving) setSelected(null); }}
        title={`Collect payment${selected ? ` · ${selected.reference}` : ""}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelected(null)} disabled={saving}>Cancel</Button>
            <Button onClick={collectPayment} loading={saving}>Record payment</Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Customer</span><span className="font-medium">{selected.customer.name}</span></div>
              <div className="mt-2 flex justify-between"><span className="text-slate-500">Outstanding</span><span className="font-semibold">{formatCents(selected.balance)}</span></div>
            </div>
            <Field label="Payment method">
              <Select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                {PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </Select>
            </Field>
            <Field label="Amount">
              <Input autoFocus inputMode="decimal" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} />
            </Field>
            <Field label="Payment reference" hint="Optional transaction/reference number">
              <Input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
      <Modal
        open={Boolean(collectedPaymentId)}
        onClose={() => setCollectedPaymentId(null)}
        title="Payment recorded"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCollectedPaymentId(null)}>Close</Button>
            {collectedPaymentId && (
              <Link href={`/credit/payments/${collectedPaymentId}/receipt`} target="_blank" rel="noreferrer">
                <Button><Printer className="h-4 w-4" /> Print receipt</Button>
              </Link>
            )}
          </>
        }
      >
        <p className="text-sm text-slate-600">The payment was saved to the customer’s account and the outstanding balance has been updated.</p>
      </Modal>
    </div>
  );
}

function Metric({ title, value, tone = "blue" }: { title: string; value: string; tone?: "blue" | "purple" | "rose" }) {
  const styles = {
    blue: "from-indigo-600 to-blue-500",
    purple: "from-purple-600 to-fuchsia-600",
    rose: "from-pink-600 to-rose-500",
  };
  return (
    <Card className={`overflow-hidden border-0 bg-gradient-to-br ${styles[tone]} text-white`}>
      <CardBody className="p-4">
        <p className="text-xs font-medium text-white/75">{title}</p>
        <p className="mt-2 truncate text-xl font-bold">{value}</p>
      </CardBody>
    </Card>
  );
}
