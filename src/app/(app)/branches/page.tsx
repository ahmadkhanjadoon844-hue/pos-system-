"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList } from "@/lib/hooks";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Pagination } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Plus, Pencil, Trash2 } from "lucide-react";

interface Branch {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

const emptyForm = { name: "", code: "", address: "", phone: "", isActive: true };

export default function BranchesPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Branch>("/api/branches", { page });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<Branch | null>(null);

  const filtered = q
    ? list.data.filter((branch) =>
        `${branch.name} ${branch.code}`.toLowerCase().includes(q.toLowerCase()),
      )
    : list.data;

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(branch: Branch) {
    setEditing(branch);
    setForm({
      name: branch.name,
      code: branch.code,
      address: branch.address ?? "",
      phone: branch.phone ?? "",
      isActive: branch.isActive,
    });
    setOpen(true);
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        code: form.code,
        address: form.address || null,
        phone: form.phone || null,
        isActive: form.isActive,
      };
      if (editing) await api.patch(`/api/branches/${editing.id}`, payload);
      else await api.post("/api/branches", payload);
      toast(editing ? "Branch updated" : "Branch created", "success");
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
      await api.delete(`/api/branches/${confirm.id}`);
      toast("Branch deleted", "success");
      setConfirm(null);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<Branch>[] = [
    { key: "name", header: "Name", render: (row) => <span className="font-medium">{row.name}</span> },
    { key: "code", header: "Code", render: (row) => <span className="font-mono text-xs">{row.code}</span> },
    { key: "address", header: "Address", render: (row) => row.address ?? "—" },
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
        title="Branches"
        description="Locations where you operate"
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Branch
          </Button>
        }
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder="Search branches…" className="w-full sm:w-72" />
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={filtered} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No branches yet" emptyDescription="Create a branch to assign users and stock." />
        {list.data.length > 0 && (
          <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit branch" : "New branch"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={!form.name.trim() || !form.code.trim()}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Code" required hint="Short unique identifier, e.g. MAIN">
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Address">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Active
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete branch"
        message={`Delete "${confirm?.name}"? Branches with sales or users cannot be deleted.`}
        confirmLabel="Delete"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
