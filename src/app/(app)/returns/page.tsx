"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Barcode, RefreshCw, Search, Undo2 } from "lucide-react";
import { useList } from "@/lib/hooks";
import { createRequestId } from "@/lib/request-id";
import { api, ApiClientError } from "@/lib/client";
import { calculateReturnLineTotal } from "@/lib/returns";
import { formatCents } from "@/lib/money";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { formatDateTime } from "@/lib/format";

interface ReturnRow {
  id: string;
  reference: string;
  total: number;
  refundMethod: string;
  status: string;
  reason: string | null;
  createdAt: string;
  sale: { id: string; reference: string; customer: { name: string } | null };
  user: { name: string };
  branch: { name: string };
  _count: { items: number };
}

interface ReturnableSale {
  id: string;
  reference: string;
  status: string;
  total: number;
  createdAt: string;
  customer: { name: string } | null;
  branch: { name: string };
  items: {
    id: string;
    name: string;
    sku: string;
    barcode: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    returnedQuantity: number;
    returnedTotal: number;
    returnedTax: number;
    remainingQuantity: number;
    trackInventory: boolean;
  }[];
}

interface ExchangeVariant {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  price: number;
  product: { name: string; unit: string };
}

function makeRequestId(): string {
  return createRequestId();
}

export default function ReturnsPage() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [historyQuery, setHistoryQuery] = useState("");
  const history = useList<ReturnRow>("/api/returns", { page, q: historyQuery });
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matches, setMatches] = useState<ReturnableSale[]>([]);
  const [sale, setSale] = useState<ReturnableSale | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const [refundMethod, setRefundMethod] = useState("CASH");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [exchangeMode, setExchangeMode] = useState(false);
  const [exchangeSearch, setExchangeSearch] = useState("");
  const [exchangeMatches, setExchangeMatches] = useState<ExchangeVariant[]>([]);
  const [exchangeVariant, setExchangeVariant] = useState<ExchangeVariant | null>(null);
  const [exchangeQuantity, setExchangeQuantity] = useState("1");

  const columns: Column<ReturnRow>[] = [
    { key: "reference", header: "Return reference", render: (row) => <Link className="font-medium text-brand-700 hover:underline" href={`/returns/${row.id}`}>{row.reference}</Link> },
    { key: "sale", header: "Original sale", render: (row) => <Link href={`/sales/${row.sale.id}`} className="text-brand-700 hover:underline">{row.sale.reference}</Link> },
    { key: "customer", header: "Customer", render: (row) => row.sale.customer?.name ?? "Walk-in" },
    { key: "items", header: "Items", render: (row) => row._count.items },
    { key: "refundMethod", header: "Method", render: (row) => <Badge tone={row.refundMethod === "CASH" ? "green" : "blue"}>{row.refundMethod}</Badge> },
    { key: "total", header: "Refund amount", render: (row) => <span className="font-medium text-red-700">-{formatCents(row.total)}</span> },
    { key: "user", header: "Processed by", render: (row) => row.user.name },
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
  ];

  async function searchSales(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = lookupQuery.trim();
    if (!query) {
      setLookupError("Enter an invoice number, SKU, or barcode.");
      setMatches([]);
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    setSale(null);
    try {
      const result = await api.get<{ data: ReturnableSale[] }>(`/api/returns/lookup?q=${encodeURIComponent(query)}`);
      setMatches(result.data);
      if (result.data.length === 0) setLookupError("No returnable sale was found for that invoice or barcode.");
    } catch (error) {
      setLookupError(error instanceof ApiClientError ? error.message : "Failed to search sales.");
    } finally {
      setLookupLoading(false);
    }
  }

  function chooseSale(selected: ReturnableSale) {
    setSale(selected);
    setMatches([]);
    setQuantities({});
    setRestock({});
    setRequestId(null);
    setExchangeMode(false);
    setExchangeSearch("");
    setExchangeMatches([]);
    setExchangeVariant(null);
    setExchangeQuantity("1");
  }

  const invalidQuantity = sale?.items.some((item) => {
    const value = Number(quantities[item.id] ?? 0);
    return value > item.remainingQuantity;
  }) ?? false;

  const refundTotal = sale?.items.reduce((sum, item) => {
    const quantity = Number(quantities[item.id] ?? 0);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > item.remainingQuantity) return sum;
    return sum + calculateReturnLineTotal({
      originalTotal: item.lineTotal,
      originalQuantity: item.quantity,
      returnedTotal: item.returnedTotal,
      returnedQuantity: item.returnedQuantity,
      quantity,
    });
  }, 0) ?? 0;

  async function processReturn() {
    if (!sale || refundTotal <= 0 || invalidQuantity) return;
    const items = sale.items
      .map((item) => ({
        saleItemId: item.id,
        quantity: Number(quantities[item.id] ?? 0),
        restock: restock[item.id] ?? true,
      }))
      .filter((item) => item.quantity > 0);
    if (items.length === 0) {
      toast("Enter a return quantity for at least one item.", "error");
      return;
    }

    const clientRequestId = requestId ?? makeRequestId();
    setRequestId(clientRequestId);
    setSaving(true);
    try {
      const created = await api.post<{ id: string; reference: string }>("/api/returns", {
        clientRequestId,
        saleId: sale.id,
        items,
        refundMethod,
        reason: reason || null,
      });
      toast(`Refund ${created.reference} processed`, "success");
      setSale(null);
      setLookupQuery("");
      setQuantities({});
      setReason("");
      setRequestId(null);
      history.reload();
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Failed to process return.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function searchExchangeVariants(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = exchangeSearch.trim();
    if (!query) {
      toast("Enter a SKU or barcode for the exchange item.", "error");
      return;
    }
    try {
      const result = await api.get<{ data: ExchangeVariant[] }>(
        `/api/products/lookup?barcode=${encodeURIComponent(query)}`,
      );
      let matches = result.data;
      if (matches.length === 0) {
        const search = await api.get<{ data: ExchangeVariant[] }>(
          `/api/products/lookup?q=${encodeURIComponent(query)}&take=20`,
        );
        matches = search.data;
      }
      setExchangeMatches(matches);
      if (matches.length === 0) toast("No exchange product was found.", "error");
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Exchange product search failed.", "error");
    }
  }

  async function processExchange() {
    if (!sale || !exchangeVariant || refundTotal <= 0 || invalidQuantity) return;
    const quantity = Number(exchangeQuantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast("Enter a valid exchange quantity.", "error");
      return;
    }
    const items = sale.items
      .map((item) => ({
        saleItemId: item.id,
        quantity: Number(quantities[item.id] ?? 0),
        restock: restock[item.id] ?? true,
      }))
      .filter((item) => item.quantity > 0);
    const clientRequestId = requestId ?? makeRequestId();
    setRequestId(clientRequestId);
    setSaving(true);
    try {
      const result = await api.post<{
        return: { reference: string };
        exchangeSale: { reference: string } | null;
        customerPays: number;
        refundableBalance: number;
      }>("/api/returns/exchange", {
        clientRequestId,
        saleId: sale.id,
        items,
        exchangeItems: [{ variantId: exchangeVariant.id, quantity, discount: 0 }],
        paymentMethod: refundMethod,
        reason: reason || null,
      });
      const difference = result.customerPays > 0
        ? `Customer pays ${formatCents(result.customerPays)}`
        : result.refundableBalance > 0
          ? `Refund balance ${formatCents(result.refundableBalance)}`
          : "Exchange balanced";
      toast(`Exchange ${result.return.reference} processed · ${difference}`, "success");
      setSale(null);
      setExchangeMode(false);
      setExchangeVariant(null);
      setExchangeMatches([]);
      setRequestId(null);
      history.reload();
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Failed to process exchange.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Returns & Refunds" description="Find a sale by invoice, SKU, or barcode, calculate the refund, and keep a searchable refund history." />

      <Card>
        <CardHeader title="Start a return" description="Scan a product barcode or search by invoice reference." />
        <CardBody>
          <form className="flex flex-col gap-3 sm:flex-row" onSubmit={searchSales}>
            <Field label="Invoice, SKU, or barcode">
              <Input
                autoFocus
                value={lookupQuery}
                onChange={(event) => setLookupQuery(event.target.value)}
                placeholder="Scan barcode or enter invoice number"
                autoComplete="off"
              />
            </Field>
            <div className="flex items-end">
              <Button type="submit" loading={lookupLoading}><Search className="h-4 w-4" /> Find sale</Button>
            </div>
          </form>
          {lookupError && <div className="mt-3"><ErrorState message={lookupError} /></div>}

          {matches.length > 0 && (
            <div className="mt-4 space-y-2">
              <h3 className="text-sm font-semibold text-slate-800">Matching returnable sales</h3>
              {matches.map((match) => (
                <div key={match.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                  <div>
                    <p className="font-medium text-slate-900">{match.reference} <span className="font-normal text-slate-500">· {match.customer?.name ?? "Walk-in"}</span></p>
                    <p className="text-xs text-slate-500">{formatDateTime(match.createdAt)} · {match.branch.name} · {match.items.length} returnable items · Sale total {formatCents(match.total)}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => chooseSale(match)}>Select sale</Button>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {sale && (
        <Card>
          <CardHeader
            title={`Return for ${sale.reference}`}
            description={`${sale.customer?.name ?? "Walk-in customer"} · ${formatDateTime(sale.createdAt)} · Original total ${formatCents(sale.total)}`}
            action={<Button size="sm" variant="ghost" onClick={() => setSale(null)}>Choose another sale</Button>}
          />
          <CardBody className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                    <th className="px-3 py-3">Item</th><th className="px-3 py-3 text-right">Sold</th><th className="px-3 py-3 text-right">Previously returned</th><th className="px-3 py-3 text-right">Return qty</th><th className="px-3 py-3 text-right">Refund</th><th className="px-3 py-3">Restock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sale.items.map((item) => {
                    const quantity = Number(quantities[item.id] ?? 0);
                    const rowRefund = Number.isFinite(quantity) && quantity > 0 && quantity <= item.remainingQuantity
                      ? calculateReturnLineTotal({
                          originalTotal: item.lineTotal,
                          originalQuantity: item.quantity,
                          returnedTotal: item.returnedTotal,
                          returnedQuantity: item.returnedQuantity,
                          quantity,
                        })
                      : 0;
                    const overLimit = quantity > item.remainingQuantity;
                    return (
                      <tr key={item.id}>
                        <td className="px-3 py-3"><p className="font-medium">{item.name}</p><p className="text-xs text-slate-500">{item.sku}{item.barcode ? ` · ${item.barcode}` : ""}</p></td>
                        <td className="px-3 py-3 text-right">{item.quantity}</td>
                        <td className="px-3 py-3 text-right">{item.returnedQuantity || "—"}</td>
                        <td className="px-3 py-3 text-right">
                          <Input
                            className="ml-auto w-24 text-right"
                            type="number"
                            min="0"
                            max={item.remainingQuantity}
                            step="any"
                            value={quantities[item.id] ?? ""}
                            onChange={(event) => {
                              setRequestId(null);
                              setQuantities((previous) => ({ ...previous, [item.id]: event.target.value }));
                            }}
                            aria-label={`Return quantity for ${item.name}`}
                          />
                          {overLimit && <span className="text-xs text-red-600">Max {item.remainingQuantity}</span>}
                        </td>
                        <td className="px-3 py-3 text-right font-medium">{formatCents(rowRefund)}</td>
                        <td className="px-3 py-3">
                          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={restock[item.id] ?? true}
                              disabled={!item.trackInventory}
                              onChange={(event) => {
                                setRequestId(null);
                                setRestock((previous) => ({ ...previous, [item.id]: event.target.checked }));
                              }}
                            />
                            {item.trackInventory ? "Return to stock" : "Not tracked"}
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Refund method">
                <Select value={refundMethod} onChange={(event) => { setRequestId(null); setRefundMethod(event.target.value); }}>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                </Select>
              </Field>
              <Field label="Reason (optional)">
                <Input value={reason} maxLength={500} onChange={(event) => { setRequestId(null); setReason(event.target.value); }} placeholder="Reason for return" />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div>
                <p className="text-sm text-slate-500">Automatic refund amount</p>
                <p className="text-xl font-semibold text-slate-900">{formatCents(refundTotal)}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setExchangeMode((current) => !current)}
                  disabled={!refundTotal || invalidQuantity}
                >
                  <RefreshCw className="h-4 w-4" /> {exchangeMode ? "Cancel exchange" : "Exchange items"}
                </Button>
                <Button variant="danger" onClick={processReturn} loading={saving} disabled={!refundTotal || invalidQuantity || exchangeMode}>
                  <Undo2 className="h-4 w-4" /> Process refund
                </Button>
              </div>
            </div>
            {exchangeMode && (
              <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 space-y-3">
                <p className="text-sm font-semibold text-slate-800">Exchange item</p>
                <form className="flex flex-col gap-2 sm:flex-row" onSubmit={searchExchangeVariants}>
                  <Field label="Exchange SKU or barcode">
                    <Input
                      value={exchangeSearch}
                      onChange={(event) => setExchangeSearch(event.target.value)}
                      placeholder="Scan or enter replacement SKU/barcode"
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button type="submit" variant="secondary"><Search className="h-4 w-4" /> Find item</Button>
                  </div>
                </form>
                {exchangeMatches.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {exchangeMatches.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => {
                          setExchangeVariant(variant);
                          setExchangeMatches([]);
                        }}
                        className={`rounded-lg border p-3 text-left text-sm ${exchangeVariant?.id === variant.id ? "border-brand-500 bg-brand-50" : "border-slate-200 bg-white hover:border-brand-300"}`}
                      >
                        <span className="block font-medium text-slate-900">{variant.product.name}{variant.name !== "Default" ? ` · ${variant.name}` : ""}</span>
                        <span className="block text-xs text-slate-500">{variant.sku} · {formatCents(variant.price)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {exchangeVariant && (
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{exchangeVariant.product.name}</p>
                      <p className="text-xs text-slate-500">{exchangeVariant.sku} · {formatCents(exchangeVariant.price)}</p>
                    </div>
                    <Field label="Quantity">
                      <Input
                        className="w-24"
                        type="number"
                        min="0.001"
                        step="any"
                        value={exchangeQuantity}
                        onChange={(event) => setExchangeQuantity(event.target.value)}
                      />
                    </Field>
                    <Button onClick={processExchange} loading={saving} disabled={!exchangeVariant || !exchangeQuantity}>
                      <RefreshCw className="h-4 w-4" /> Process exchange
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Refund history"
          description="Completed refunds, payment methods, and printable receipts."
          action={
            <div className="flex gap-2">
              <Input className="w-56" value={historyQuery} placeholder="Search returns or invoices" onChange={(event) => { setPage(1); setHistoryQuery(event.target.value); }} />
              <Button variant="secondary" size="sm" onClick={() => { setPage(1); history.reload(); }}><Barcode className="h-4 w-4" /> Refresh</Button>
            </div>
          }
        />
        <DataTable columns={columns} rows={history.data} loading={history.loading} error={history.error} rowKey={(row) => row.id} emptyTitle="No refunds yet" emptyDescription="Completed returns will appear in this history." />
        {history.data.length > 0 && <Pagination page={history.page} totalPages={history.totalPages} total={history.total} onChange={setPage} />}
      </Card>
    </div>
  );
}
