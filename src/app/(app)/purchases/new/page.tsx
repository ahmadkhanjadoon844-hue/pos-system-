"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client";
import { useOptions } from "@/lib/hooks";
import { toCents, formatCents } from "@/lib/money";
import { Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { Plus, Trash2, Search } from "lucide-react";

interface Supplier { id: string; name: string }
interface Branch { id: string; name: string }
interface LookupVariant {
  id: string;
  name: string;
  sku: string;
  cost: number;
  product: { name: string };
}
interface Line {
  variantId: string;
  label: string;
  quantity: string;
  unitCost: string;
}

function dollarsToCents(value: string): number {
  try {
    return value ? toCents(value) : 0;
  } catch {
    return 0;
  }
}

export default function NewPurchasePage() {
  const router = useRouter();
  const { toast } = useToast();
  const suppliers = useOptions<Supplier>("/api/suppliers");
  const branches = useOptions<Branch>("/api/branches");

  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [notes, setNotes] = useState("");
  const [discount, setDiscount] = useState("");
  const [tax, setTax] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LookupVariant[]>([]);
  const [saving, setSaving] = useState(false);

  async function search(value: string) {
    setQuery(value);
    if (value.trim().length < 1) {
      setResults([]);
      return;
    }
    try {
      const res = await api.get<{ data: LookupVariant[] }>(`/api/products/lookup?q=${encodeURIComponent(value)}`);
      setResults(res.data);
    } catch {
      setResults([]);
    }
  }

  function addLine(variant: LookupVariant) {
    setLines((prev) => [
      ...prev,
      {
        variantId: variant.id,
        label: `${variant.product.name}${variant.name !== "Default" ? ` · ${variant.name}` : ""} (${variant.sku})`,
        quantity: "1",
        unitCost: (variant.cost / 100).toFixed(2),
      },
    ]);
    setQuery("");
    setResults([]);
  }

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + Math.round(dollarsToCents(line.unitCost) * (Number(line.quantity) || 0)),
    0,
  );
  const discountCents = dollarsToCents(discount);
  const taxCents = dollarsToCents(tax);
  const total = Math.max(0, subtotal - discountCents + taxCents);

  async function save(status: "DRAFT" | "ORDERED") {
    if (!supplierId) {
      toast("Select a supplier", "error");
      return;
    }
    if (lines.length === 0) {
      toast("Add at least one item", "error");
      return;
    }
    setSaving(true);
    try {
      const purchase = await api.post<{ id: string }>("/api/purchases", {
        supplierId,
        branchId: branchId || null,
        status,
        notes: notes || null,
        discount: discountCents,
        tax: taxCents,
        items: lines.map((line) => ({
          variantId: line.variantId,
          quantity: Number(line.quantity) || 0,
          unitCost: dollarsToCents(line.unitCost),
        })),
      });
      toast("Purchase created", "success");
      router.push(`/purchases/${purchase.id}`);
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to create purchase", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="New Purchase" description="Create a purchase order to restock inventory" />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Items" />
            <CardBody className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input value={query} onChange={(e) => search(e.target.value)} placeholder="Search products to add…" className="pl-9" />
                {results.length > 0 && (
                  <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {results.map((variant) => (
                      <button
                        key={variant.id}
                        onClick={() => addLine(variant)}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                      >
                        <span>
                          {variant.product.name}
                          {variant.name !== "Default" && <span className="text-slate-500"> · {variant.name}</span>}
                          <span className="ml-2 text-xs text-slate-400">{variant.sku}</span>
                        </span>
                        <span className="text-xs text-slate-500">{formatCents(variant.cost)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {lines.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">No items added yet.</p>
              ) : (
                <div className="space-y-2">
                  {lines.map((line, index) => (
                    <div key={`${line.variantId}-${index}`} className="grid grid-cols-12 items-center gap-2 rounded-lg border border-slate-200 p-2">
                      <p className="col-span-6 truncate text-sm text-slate-700">{line.label}</p>
                      <Input className="col-span-2" value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} inputMode="decimal" placeholder="Qty" />
                      <Input className="col-span-2" value={line.unitCost} onChange={(e) => updateLine(index, { unitCost: e.target.value })} inputMode="decimal" placeholder="Unit cost" />
                      <p className="col-span-1 text-right text-sm">{formatCents(Math.round(dollarsToCents(line.unitCost) * (Number(line.quantity) || 0)))}</p>
                      <button onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))} className="col-span-1 justify-self-end rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Details" />
            <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Supplier" required>
                <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">Select a supplier</option>
                  {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                </Select>
              </Field>
              <Field label="Branch">
                <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  <option value="">My branch</option>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              </div>
            </CardBody>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader title="Summary" />
          <CardBody className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatCents(subtotal)}</span></div>
            <Field label="Discount"><Input value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0.00" inputMode="decimal" /></Field>
            <Field label="Tax"><Input value={tax} onChange={(e) => setTax(e.target.value)} placeholder="0.00" inputMode="decimal" /></Field>
            <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-semibold"><span>Total</span><span>{formatCents(total)}</span></div>
            <div className="flex gap-2 pt-2">
              <Button variant="secondary" className="flex-1" onClick={() => save("DRAFT")} loading={saving}>Save Draft</Button>
              <Button className="flex-1" onClick={() => save("ORDERED")} loading={saving}>Place Order</Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
