"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList } from "@/lib/hooks";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Pagination, Textarea } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Plus, Pencil, Trash2 } from "lucide-react";

interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
}

const emptyForm = { name: "", contactName: "", email: "", phone: "", address: "", notes: "", isActive: true };

export default function SuppliersPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Supplier>("/api/suppliers", { q, page });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<Supplier | null>(null);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(supplier: Supplier) {
    setEditing(supplier);
    setForm({
      name: supplier.name,
      contactName: supplier.contactName ?? "",
      email: supplier.email ?? "",
      phone: supplier.phone ?? "",
      address: supplier.address ?? "",
      notes: supplier.notes ?? "",
      isActive: supplier.isActive,
    });
    setOpen(true);
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        contactName: form.contactName || null,
        email: form.email || null,
        phone: form.phone || null,
        address: form.address || null,
        notes: form.notes || null,
        isActive: form.isActive,
      };
      if (editing) await api.patch(`/api/suppliers/${editing.id}`, payload);
      else await api.post("/api/suppliers", payload);
      toast(editing ? "Supplier updated" : "Supplier created", "success");
      setOpen(false);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to save", "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm) return;
    try {
      await api.delete(`/api/suppliers/${confirm.id}`);
      toast("Supplier deleted", "success");
      setConfirm(null);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<Supplier>[] = [
    { key: "name", header: "Name", render: (row) => <span className="font-medium">{row.name}</span> },
    { key: "contactName", header: "Contact", render: (row) => row.contactName ?? "—" },
    { key: "email", header: "Email", render: (row) => row.email ?? "—" },
    { key: "phone", header: "Phone", render: (row) => row.phone ?? "—" },
    {
      key: "isActive",
      header: "Status",
      render: (row) => <Badge tone={row.isActive ? "green" : "gray"}>{row.isActive ? "Active" : "Inactive"}</Badge>,
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <button onClick={() => openEdit(row)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Edit">
            <Pencil className="h-4 w-4" />
          </button>
          <button onClick={() => setConfirm(row)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label="Delete">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Suppliers"
        description="Vendors you purchase stock from"
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Supplier
          </Button>
        }
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search suppliers…" className="w-full sm:w-72" />
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No suppliers yet" emptyDescription="Add a supplier to start creating purchase orders." />
        {list.data.length > 0 && (
          <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit supplier" : "New supplier"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={!form.name.trim()}>Save</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Contact person">
            <Input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Address">
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Notes">
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Active
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete supplier"
        message={`Delete "${confirm?.name}"? Suppliers with purchases cannot be deleted.`}
        confirmLabel="Delete"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
