"use client";

import { useState, type FormEvent } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useFetch, useList, useOptions } from "@/lib/hooks";
import { createRequestId } from "@/lib/request-id";
import { Badge, Button, Card, CardBody, Field, Input, Modal, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Plus, RefreshCw } from "lucide-react";
import { formatDateTime } from "@/lib/format";

interface Branch { id: string; name: string }
interface LookupVariant { id: string; sku: string; product: { name: string }; inventory: { quantity: number }[] }
interface Transfer {
  id: string;
  reference: string;
  status: string;
  note: string | null;
  createdAt: string;
  fromBranch: { name: string };
  toBranch: { name: string };
  items: { id: string; variantId: string; quantity: number }[];
}

export default function StockTransfersPage() {
  const { toast } = useToast();
  const branches = useOptions<Branch>("/api/branches?all=1");
  const [page, setPage] = useState(1);
  const transfers = useList<Transfer>("/api/inventory/transfers", { page });
  const [open, setOpen] = useState(false);
  const [fromBranchId, setFromBranchId] = useState("");
  const [toBranchId, setToBranchId] = useState("");
  const [query, setQuery] = useState("");
  const [variant, setVariant] = useState<LookupVariant | null>(null);
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function searchVariant(event: FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    try {
      const exact = await api.get<{ data: LookupVariant[] }>(`/api/products/lookup?barcode=${encodeURIComponent(query.trim())}`);
      let found = exact.data[0];
      if (!found) {
        const search = await api.get<{ data: LookupVariant[] }>(`/api/products/lookup?q=${encodeURIComponent(query.trim())}`);
        found = search.data[0];
      }
      setVariant(found ?? null);
      if (!found) toast("Product not found", "error");
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Search failed", "error");
    }
  }

  async function submitTransfer() {
    const amount = Number(quantity);
    if (!fromBranchId || !toBranchId || fromBranchId === toBranchId || !variant || !Number.isFinite(amount) || amount <= 0) {
      toast("Choose two different branches and enter a valid quantity", "error");
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/inventory/transfers", {
        clientRequestId: createRequestId(),
        fromBranchId,
        toBranchId,
        note: note || null,
        items: [{ variantId: variant.id, quantity: amount }],
      });
      toast("Stock transfer completed", "success");
      setOpen(false);
      setQuantity("");
      setNote("");
      setVariant(null);
      setQuery("");
      transfers.reload();
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : "Transfer failed", "error");
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<Transfer>[] = [
    { key: "reference", header: "Reference", render: (row) => <span className="font-medium">{row.reference}</span> },
    { key: "from", header: "From", render: (row) => row.fromBranch.name },
    { key: "to", header: "To", render: (row) => row.toBranch.name },
    { key: "items", header: "Items", render: (row) => row.items.length },
    { key: "status", header: "Status", render: (row) => <Badge tone="green">{row.status}</Badge> },
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Stock Transfers" description="Move inventory between branches with a complete stock movement audit trail." action={
        <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New transfer</Button>
      } />
      <Card>
        <DataTable columns={columns} rows={transfers.data} loading={transfers.loading} error={transfers.error} rowKey={(row) => row.id} emptyTitle="No stock transfers" />
        {transfers.data.length > 0 && <Pagination page={transfers.page} totalPages={transfers.totalPages} total={transfers.total} onChange={setPage} />}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Create stock transfer" footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submitTransfer} loading={saving} disabled={!variant}>Transfer stock</Button>
        </>
      }>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From branch"><Select value={fromBranchId} onChange={(event) => setFromBranchId(event.target.value)}><option value="">Select branch</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></Field>
          <Field label="To branch"><Select value={toBranchId} onChange={(event) => setToBranchId(event.target.value)}><option value="">Select branch</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></Field>
          <div className="sm:col-span-2">
            <form onSubmit={searchVariant} className="flex gap-2">
              <div className="flex-1">
                <Field label="Product SKU or barcode"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Scan or enter SKU/barcode" /></Field>
              </div>
              <div className="flex items-end"><Button type="submit" variant="secondary"><RefreshCw className="h-4 w-4" /> Find</Button></div>
            </form>
          </div>
          {variant && <div className="sm:col-span-2 rounded-lg border border-slate-200 p-3"><p className="font-medium">{variant.product.name}</p><p className="text-xs text-slate-500">{variant.sku}</p></div>}
          <Field label="Quantity"><Input type="number" min="0.001" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
          <Field label="Note"><Input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
