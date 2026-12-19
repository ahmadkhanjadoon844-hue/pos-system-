"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList } from "@/lib/hooks";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Pagination } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { formatDateTime } from "@/lib/format";
import { Printer, SlidersHorizontal } from "lucide-react";

interface InventoryRow {
  id: string;
  quantity: number;
  reorderLevel: number;
  updatedAt: string;
  branch: { id: string; name: string };
  variant: { id: string; name: string; sku: string; product: { id: string; name: string; unit: string } };
}

interface MovementRow {
  id: string;
  type: string;
  quantity: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
  branch: { name: string };
  user: { name: string } | null;
  variant: { sku: string; product: { name: string } };
}

export default function InventoryPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [movementPage, setMovementPage] = useState(1);

  const list = useList<InventoryRow>("/api/inventory", { q, lowStock: lowOnly ? "1" : undefined, page });
  const movements = useList<MovementRow>("/api/inventory/movements", { page: movementPage });

  const [adjusting, setAdjusting] = useState<InventoryRow | null>(null);
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function submitAdjust() {
    if (!adjusting) return;
    const value = Number(delta);
    if (!Number.isFinite(value) || value === 0) {
      toast("Enter a non-zero adjustment", "error");
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/inventory/adjust", {
        variantId: adjusting.variant.id,
        branchId: adjusting.branch.id,
        delta: value,
        note: note || null,
      });
      toast("Stock adjusted", "success");
      setAdjusting(null);
      setDelta("");
      setNote("");
      list.reload();
      movements.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Adjustment failed", "error");
    } finally {
      setSaving(false);
    }
  }

  async function printLabel(row: InventoryRow) {
    try {
      const label = await api.get<{
        productName: string;
        variantName: string;
        sku: string;
        barcode: string | null;
        price: number;
        quantity: number;
      }>(`/api/inventory/labels?variantId=${encodeURIComponent(row.variant.id)}&branchId=${encodeURIComponent(row.branch.id)}&quantity=1`);
      const printable = window.open("", "_blank", "noopener,noreferrer");
      if (!printable) {
        toast("Allow pop-ups to print barcode labels", "error");
        return;
      }
      const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]!,
      );
      printable.document.write(`<!doctype html><html><head><title>Barcode Label</title><style>@page{size:58mm 40mm;margin:2mm}body{font-family:Arial,sans-serif;text-align:center;margin:0}.label{width:54mm;height:36mm;border:1px dashed #999;padding:2mm;box-sizing:border-box}.name{font-size:11px;font-weight:bold}.code{font-family:monospace;font-size:14px;letter-spacing:1px}.price{font-size:12px}</style></head><body><div class="label"><div class="name">${escapeHtml(label.productName)}</div><div>${escapeHtml(label.variantName)}</div><div class="code">${escapeHtml(label.barcode || label.sku)}</div><div class="price">$${(label.price / 100).toFixed(2)}</div></div><script>window.onload=()=>window.print()<\\/script></body></html>`);
      printable.document.close();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Could not prepare barcode label", "error");
    }
  }

  const columns: Column<InventoryRow>[] = [
    {
      key: "product",
      header: "Product",
      render: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.variant.product.name}</p>
          <p className="text-xs text-slate-400">{row.variant.sku}{row.variant.name !== "Default" ? ` · ${row.variant.name}` : ""}</p>
        </div>
      ),
    },
    { key: "branch", header: "Branch", render: (row) => row.branch.name },
    { key: "quantity", header: "On hand", render: (row) => `${row.quantity} ${row.variant.product.unit}` },
    { key: "reorder", header: "Reorder level", render: (row) => row.reorderLevel },
    {
      key: "status",
      header: "Status",
      render: (row) =>
        row.reorderLevel > 0 && row.quantity <= row.reorderLevel ? (
          <Badge tone="amber">Low stock</Badge>
        ) : (
          <Badge tone="green">OK</Badge>
        ),
    },
    { key: "updatedAt", header: "Updated", render: (row) => formatDateTime(row.updatedAt) },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => void printLabel(row)}>
            <Printer className="h-4 w-4" /> Label
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAdjusting(row)}>
            <SlidersHorizontal className="h-4 w-4" /> Adjust
          </Button>
        </div>
      ),
    },
  ];

  const movementColumns: Column<MovementRow>[] = [
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
    { key: "product", header: "Product", render: (row) => <div><p className="font-medium">{row.variant.product.name}</p><p className="text-xs text-slate-400">{row.variant.sku}</p></div> },
    { key: "type", header: "Type", render: (row) => <Badge tone={row.quantity >= 0 ? "green" : "red"}>{row.type}</Badge> },
    { key: "quantity", header: "Change", render: (row) => <span className={row.quantity >= 0 ? "text-emerald-600" : "text-red-600"}>{row.quantity > 0 ? "+" : ""}{row.quantity}</span> },
    { key: "balanceAfter", header: "Balance", render: (row) => row.balanceAfter },
    { key: "branch", header: "Branch", render: (row) => row.branch.name },
    { key: "user", header: "User", render: (row) => row.user?.name ?? "System" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Inventory" description="Stock levels, adjustments and movement history" />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by product or SKU…" className="w-full sm:w-80" />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={lowOnly} onChange={(e) => { setLowOnly(e.target.checked); setPage(1); }} />
              Low stock only
            </label>
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No inventory records" emptyDescription="Inventory appears once products exist." />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>

      <Card>
        <CardHeader title="Stock movements" description="Every stock change is recorded" />
        <DataTable columns={movementColumns} rows={movements.data} loading={movements.loading} error={movements.error} rowKey={(row) => row.id} emptyTitle="No movements yet" />
        {movements.data.length > 0 && <Pagination page={movements.page} totalPages={movements.totalPages} total={movements.total} onChange={setMovementPage} />}
      </Card>

      <Modal
        open={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        title="Adjust stock"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjusting(null)} disabled={saving}>Cancel</Button>
            <Button onClick={submitAdjust} loading={saving}>Apply</Button>
          </>
        }
      >
        {adjusting && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-800">{adjusting.variant.product.name}</p>
              <p className="text-slate-500">{adjusting.variant.sku} · {adjusting.branch.name}</p>
              <p className="mt-1 text-slate-600">Current stock: {adjusting.quantity}</p>
            </div>
            <Field label="Adjustment" hint="Use a negative value to reduce stock">
              <Input value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="e.g. 10 or -3" inputMode="decimal" />
            </Field>
            <Field label="Reason / note">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Stock count, damage, transfer…" />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
