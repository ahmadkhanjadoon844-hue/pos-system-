"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList, useOptions } from "@/lib/hooks";
import { toCents, formatCents } from "@/lib/money";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { formatDate } from "@/lib/format";
import { Plus, Pencil, Trash2 } from "lucide-react";

interface Expense {
  id: string;
  category: string;
  amount: number;
  note: string | null;
  incurredAt: string;
  branch: { id: string; name: string };
  user: { id: string; name: string };
}

interface Branch { id: string; name: string }

const emptyForm = { category: EXPENSE_CATEGORIES[0] as string, amount: "", incurredAt: "", note: "", branchId: "" };

export default function ExpensesPage() {
  const { toast } = useToast();
  const [category, setCategory] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Expense>("/api/expenses", { category, from, to, page });
  const branches = useOptions<Branch>("/api/branches");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Expense | null>(null);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, incurredAt: new Date().toISOString().slice(0, 10) });
    setError(null);
    setOpen(true);
  }

  function openEdit(expense: Expense) {
    setEditing(expense);
    setForm({
      category: expense.category,
      amount: (expense.amount / 100).toFixed(2),
      incurredAt: expense.incurredAt.slice(0, 10),
      note: expense.note ?? "",
      branchId: expense.branch.id,
    });
    setError(null);
    setOpen(true);
  }

  async function save() {
    setError(null);
    let amount = 0;
    try {
      amount = form.amount ? toCents(form.amount) : 0;
    } catch {
      setError("Invalid amount");
      return;
    }
    if (amount <= 0) {
      setError("Amount must be greater than zero");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        category: form.category,
        amount,
        note: form.note || null,
        incurredAt: form.incurredAt ? new Date(form.incurredAt).toISOString() : undefined,
      };
      if (form.branchId) payload.branchId = form.branchId;
      if (editing) await api.patch(`/api/expenses/${editing.id}`, payload);
      else await api.post("/api/expenses", payload);
      toast(editing ? "Expense updated" : "Expense recorded", "success");
      setOpen(false);
      list.reload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm) return;
    try {
      await api.delete(`/api/expenses/${confirm.id}`);
      toast("Expense deleted", "success");
      setConfirm(null);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<Expense>[] = [
    { key: "incurredAt", header: "Date", render: (row) => formatDate(row.incurredAt) },
    { key: "category", header: "Category", render: (row) => <span className="font-medium">{row.category}</span> },
    { key: "note", header: "Description", render: (row) => row.note ?? "—" },
    { key: "branch", header: "Branch", render: (row) => row.branch.name },
    { key: "user", header: "Recorded by", render: (row) => row.user.name },
    { key: "amount", header: "Amount", className: "text-right", render: (row) => <span className="font-medium">{formatCents(row.amount)}</span> },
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
        title="Expenses"
        description="Track business spending"
        action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> New Expense</Button>}
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="sm:w-48">
              <option value="">All categories</option>
              {EXPENSE_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </Select>
            <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="sm:w-44" />
            <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="sm:w-44" />
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No expenses recorded" />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit expense" : "New expense"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <Field label="Category" required>
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {EXPENSE_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </Select>
          </Field>
          <Field label="Amount" required><Input value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" inputMode="decimal" /></Field>
          <Field label="Date"><Input type="date" value={form.incurredAt} onChange={(e) => setForm({ ...form, incurredAt: e.target.value })} /></Field>
          <Field label="Branch">
            <Select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
              <option value="">My branch</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </Select>
          </Field>
          <Field label="Description"><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete expense"
        message="This expense record will be permanently removed."
        confirmLabel="Delete"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
