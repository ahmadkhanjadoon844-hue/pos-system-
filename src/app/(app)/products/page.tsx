"use client";

import { useEffect, useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList, useOptions } from "@/lib/hooks";
import { toCents, formatCents } from "@/lib/money";
import { UNITS } from "@/lib/constants";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Pagination, Select, Textarea } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Plus, Pencil, Trash2, X, ImagePlus } from "lucide-react";

interface VariantRow {
  id?: string;
  name: string;
  sku: string;
  barcode: string;
  price: string;
  cost: string;
  isActive: boolean;
}

interface ProductRow {
  id: string;
  name: string;
  sku: string;
  imageUrl: string | null;
  barcode: string | null;
  price: number;
  cost: number;
  unit: string;
  isActive: boolean;
  lowStockAlert: number;
  inventoryVisible?: boolean;
  category: { id: string; name: string } | null;
  taxRate: { id: string; name: string; rate: number } | null;
  variants: { id: string; sku: string; inventory: { quantity: number }[] }[];
}

interface Category { id: string; name: string }
interface TaxRate { id: string; name: string; rate: number }

const emptyVariant = (): VariantRow => ({ name: "Default", sku: "", barcode: "", price: "", cost: "", isActive: true });

const emptyForm = {
  name: "",
  sku: "",
  barcode: "",
  imageUrl: "",
  description: "",
  categoryId: "",
  taxRateId: "",
  unit: "pcs",
  price: "",
  cost: "",
  lowStockAlert: "0",
  trackInventory: true,
  isActive: true,
  variants: [emptyVariant()],
};

function dollarsToCents(value: string): number {
  try {
    return value ? toCents(value) : 0;
  } catch {
    return 0;
  }
}

export default function ProductsPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<ProductRow>("/api/products", { q, categoryId, page });
  const categories = useOptions<Category>("/api/categories");
  const taxRates = useOptions<TaxRate>("/api/tax-rates");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<ProductRow | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  useEffect(() => {
    if (!selectedImage) {
      setImagePreview(null);
      return;
    }
    const preview = URL.createObjectURL(selectedImage);
    setImagePreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [selectedImage]);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, variants: [emptyVariant()] });
    setSelectedImage(null);
    setFormError(null);
    setOpen(true);
  }

  async function openEdit(product: ProductRow) {
    setFormError(null);
    try {
      const detail = await api.get<{
        name: string; sku: string; barcode: string | null; imageUrl: string | null; description: string | null;
        categoryId: string | null; taxRateId: string | null; unit: string;
        price: number; cost: number; lowStockAlert: number; trackInventory: boolean; isActive: boolean;
        variants: { id: string; name: string; sku: string; barcode: string | null; price: number; cost: number; isActive: boolean }[];
      }>(`/api/products/${product.id}`);
      setEditing(product);
      setForm({
        name: detail.name,
        sku: detail.sku,
        barcode: detail.barcode ?? "",
        imageUrl: detail.imageUrl ?? "",
        description: detail.description ?? "",
        categoryId: detail.categoryId ?? "",
        taxRateId: detail.taxRateId ?? "",
        unit: detail.unit,
        price: (detail.price / 100).toFixed(2),
        cost: (detail.cost / 100).toFixed(2),
        lowStockAlert: String(detail.lowStockAlert),
        trackInventory: detail.trackInventory,
        isActive: detail.isActive,
        variants: detail.variants.map((variant) => ({
          id: variant.id,
          name: variant.name,
          sku: variant.sku,
          barcode: variant.barcode ?? "",
          price: (variant.price / 100).toFixed(2),
          cost: (variant.cost / 100).toFixed(2),
          isActive: variant.isActive,
        })),
      });
      setSelectedImage(null);
      setOpen(true);
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to load product", "error");
    }
  }

  function updateVariant(index: number, patch: Partial<VariantRow>) {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    }));
  }

  async function save() {
    setFormError(null);
    if (!form.name.trim() || !form.sku.trim()) {
      setFormError("Name and SKU are required");
      return;
    }
    if (form.variants.some((variant) => !variant.name.trim() || !variant.sku.trim())) {
      setFormError("Every variant needs a name and SKU");
      return;
    }
    setSaving(true);
    try {
      let imageUrl = form.imageUrl || null;
      if (selectedImage) {
        setUploadingImage(true);
        const imageData = new FormData();
        imageData.append("image", selectedImage);
        const uploaded = await api.upload<{ imageUrl: string }>("/api/products/image", imageData);
        imageUrl = uploaded.imageUrl;
      }
      const payload = {
        name: form.name,
        sku: form.sku,
        barcode: form.barcode || null,
        imageUrl,
        description: form.description || null,
        categoryId: form.categoryId || null,
        taxRateId: form.taxRateId || null,
        unit: form.unit,
        price: dollarsToCents(form.price),
        cost: dollarsToCents(form.cost),
        lowStockAlert: Number(form.lowStockAlert) || 0,
        trackInventory: form.trackInventory,
        isActive: form.isActive,
        variants: form.variants.map((variant) => ({
          ...(variant.id ? { id: variant.id } : {}),
          name: variant.name,
          sku: variant.sku,
          barcode: variant.barcode || null,
          price: dollarsToCents(variant.price),
          cost: dollarsToCents(variant.cost),
          isActive: variant.isActive,
        })),
      };
      if (editing) await api.patch(`/api/products/${editing.id}`, payload);
      else await api.post("/api/products", payload);
      toast(editing ? "Product updated" : "Product created", "success");
      setOpen(false);
      list.reload();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Failed to save";
      setFormError(message);
      toast(message, "error");
    } finally {
      setUploadingImage(false);
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm) return;
    try {
      await api.delete(`/api/products/${confirm.id}`);
      toast("Product deactivated", "success");
      setConfirm(null);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<ProductRow>[] = [
    { key: "name", header: "Product", render: (row) => <div className="flex items-center gap-3">{row.imageUrl ? <img src={row.imageUrl} alt="" className="h-10 w-10 rounded-lg bg-slate-100 object-contain" loading="lazy" /> : <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><ImagePlus className="h-4 w-4" /></span>}<span><span className="block font-medium">{row.name}</span><span className="text-xs text-slate-400">{row.sku}</span></span></div> },
    { key: "category", header: "Category", render: (row) => row.category?.name ?? "—" },
    { key: "price", header: "Price", render: (row) => formatCents(row.price) },
    { key: "cost", header: "Cost", render: (row) => formatCents(row.cost) },
    {
      key: "stock",
      header: "Stock",
      render: (row) => row.inventoryVisible === false
        ? "—"
        : row.variants.reduce(
            (sum, variant) =>
              sum + variant.inventory.reduce((subtotal, item) => subtotal + item.quantity, 0),
            0,
          ),
    },
    { key: "tax", header: "Tax", render: (row) => (row.taxRate ? `${row.taxRate.rate}%` : "—") },
    { key: "isActive", header: "Status", render: (row) => <Badge tone={row.isActive ? "green" : "gray"}>{row.isActive ? "Active" : "Inactive"}</Badge> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <button onClick={() => openEdit(row)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Edit"><Pencil className="h-4 w-4" /></button>
          <button onClick={() => setConfirm(row)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Products"
        description="Manage your catalog, variants, SKUs and barcodes"
        action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> New Product</Button>}
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search products, SKU or barcode…" className="w-full sm:w-80" />
            <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className="sm:w-48">
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </Select>
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No products yet" emptyDescription="Create a product to start selling." />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit product" : "New product"}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving || uploadingImage}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Base SKU" required><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></Field>
            <Field label="Product barcode" hint="Used when scanning this product in the POS. Use variant barcodes when each variant has its own code.">
              <Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
            </Field>
            <Field label="Product image" hint="JPEG, PNG, or WebP · up to 5 MB">
              <div className="flex items-center gap-3">
                {(imagePreview || form.imageUrl) ? (
                  <img src={imagePreview ?? form.imageUrl} alt={`${form.name || "Product"} preview`} className="h-16 w-16 rounded-lg border border-slate-200 bg-slate-50 object-contain" />
                ) : (
                  <span className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400"><ImagePlus className="h-5 w-5" /></span>
                )}
                <div className="min-w-0 flex-1">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Choose product image"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (!file) return;
                      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                        setFormError("Choose a JPEG, PNG, or WebP image");
                        event.target.value = "";
                        return;
                      }
                      if (file.size > 5 * 1024 * 1024) {
                        setFormError("Image must be smaller than 5 MB");
                        event.target.value = "";
                        return;
                      }
                      setFormError(null);
                      setSelectedImage(file);
                    }}
                    className="block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
                  />
                  {(form.imageUrl || selectedImage) && (
                    <button
                      type="button"
                      onClick={() => { setSelectedImage(null); setForm({ ...form, imageUrl: "" }); }}
                      className="mt-1 text-xs font-medium text-red-600 hover:underline"
                    >
                      Remove image
                    </button>
                  )}
                </div>
              </div>
            </Field>
            <Field label="Unit">
              <Select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </Select>
            </Field>
            <Field label="Category">
              <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <option value="">Uncategorized</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </Select>
            </Field>
            <Field label="Tax rate">
              <Select value={form.taxRateId} onChange={(e) => setForm({ ...form, taxRateId: e.target.value })}>
                <option value="">No tax</option>
                {taxRates.map((rate) => <option key={rate.id} value={rate.id}>{rate.name} ({rate.rate}%)</option>)}
              </Select>
            </Field>
            <Field label="Selling price"><Input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0.00" inputMode="decimal" /></Field>
            <Field label="Cost price"><Input value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} placeholder="0.00" inputMode="decimal" /></Field>
            <Field label="Low stock alert" hint="Reorder when stock reaches this level"><Input value={form.lowStockAlert} onChange={(e) => setForm({ ...form, lowStockAlert: e.target.value })} inputMode="numeric" /></Field>
            <div className="flex items-end gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.trackInventory} onChange={(e) => setForm({ ...form, trackInventory: e.target.checked })} />
                Track inventory
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Active
              </label>
            </div>
            <div className="sm:col-span-2">
              <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">Variants</h3>
              <Button size="sm" variant="secondary" onClick={() => setForm((prev) => ({ ...prev, variants: [...prev.variants, { ...emptyVariant(), name: "" }] }))}>
                <Plus className="h-4 w-4" /> Add variant
              </Button>
            </div>
            <div className="space-y-2">
              {form.variants.map((variant, index) => (
                <div key={index} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-6">
                  <Input placeholder="Name" value={variant.name} onChange={(e) => updateVariant(index, { name: e.target.value })} />
                  <Input placeholder="SKU" value={variant.sku} onChange={(e) => updateVariant(index, { sku: e.target.value })} />
                  <Input placeholder="Variant barcode" aria-label={`Barcode for variant ${index + 1}`} value={variant.barcode} onChange={(e) => updateVariant(index, { barcode: e.target.value })} />
                  <Input placeholder="Price" value={variant.price} onChange={(e) => updateVariant(index, { price: e.target.value })} inputMode="decimal" />
                  <Input placeholder="Cost" value={variant.cost} onChange={(e) => updateVariant(index, { cost: e.target.value })} inputMode="decimal" />
                  <div className="flex items-center justify-end">
                    <button
                      onClick={() => setForm((prev) => ({ ...prev, variants: prev.variants.filter((_, i) => i !== index) }))}
                      disabled={form.variants.length <= 1}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                      aria-label="Remove variant"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Deactivate product"
        message={`Deactivate "${confirm?.name}"? It will be hidden from the POS but sales history is preserved.`}
        confirmLabel="Deactivate"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
