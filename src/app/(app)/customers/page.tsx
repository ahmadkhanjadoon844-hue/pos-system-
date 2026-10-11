"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList } from "@/lib/hooks";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Pagination } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Plus, Pencil, Trash2 } from "lucide-react";

interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  loyaltyPoints: number;
  isActive: boolean;
  _count?: { sales: number };
}

const emptyForm = { name: "", email: "", phone: "", address: "", isActive: true };

export default function CustomersPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Customer>("/api/customers", { q, page });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<Customer | null>(null);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(customer: Customer) {
    setEditing(customer);
    setForm({
      name: customer.name,
      email: customer.email ?? "",
      phone: customer.phone ?? "",
      address: customer.address ?? "",
      isActive: customer.isActive,
    });
    setOpen(true);
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        email: form.email || null,
        phone: form.phone || null,
        address: form.address || null,
        isActive: form.isActive,
      };
      if (editing) await api.patch(`/api/customers/${editing.id}`, payload);
      else await api.post("/api/customers", payload);
      toast(editing ? "Customer updated" : "Customer created", "success");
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
      await api.delete(`/api/customers/${confirm.id}`);
      toast("Customer deleted", "success");
      setConfirm(null);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<Customer>[] = [
    { key: "name", header: "Name", render: (row) => <span className="font-medium">{row.name}</span> },
    { key: "phone", header: "Phone", render: (row) => row.phone ?? "—" },
    { key: "email", header: "Email", render: (row) => row.email ?? "—" },
    { key: "sales", header: "Orders", render: (row) => row._count?.sales ?? 0 },
    { key: "loyaltyPoints", header: "Points", render: (row) => row.loyaltyPoints },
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
        title="Customers"
        description="People and businesses that buy from you"
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Customer
          </Button>
        }
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search customers…" className="w-full sm:w-72" />
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No customers yet" emptyDescription="Add customers to attach them to sales." />
        {list.data.length > 0 && (
          <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit customer" : "New customer"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={!form.name.trim()}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Address">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Active
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete customer"
        message={`Delete "${confirm?.name}"? Customers with sales history cannot be deleted.`}
        confirmLabel="Delete"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
