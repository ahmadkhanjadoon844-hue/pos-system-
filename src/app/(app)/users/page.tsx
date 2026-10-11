"use client";

import { useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useList, useOptions } from "@/lib/hooks";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { formatDateTime } from "@/lib/format";
import { Plus, Pencil, Trash2 } from "lucide-react";

interface UserRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  role: { id: string; name: string };
  branch: { id: string; name: string } | null;
}

interface Role { id: string; name: string }
interface Branch { id: string; name: string }

const emptyForm = { name: "", email: "", password: "", phone: "", roleId: "", branchId: "", isActive: true };

export default function UsersPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<UserRow>("/api/users", { q, page });
  const roles = useOptions<Role>("/api/roles");
  const branches = useOptions<Branch>("/api/branches");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<UserRow | null>(null);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, roleId: roles[0]?.id ?? "" });
    setError(null);
    setOpen(true);
  }

  function openEdit(user: UserRow) {
    setEditing(user);
    setForm({
      name: user.name,
      email: user.email,
      password: "",
      phone: user.phone ?? "",
      roleId: user.role.id,
      branchId: user.branch?.id ?? "",
      isActive: user.isActive,
    });
    setError(null);
    setOpen(true);
  }

  async function save() {
    setError(null);
    if (!form.name.trim() || !form.email.trim() || !form.roleId) {
      setError("Name, email and role are required");
      return;
    }
    if (!editing && form.password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        email: form.email,
        phone: form.phone || null,
        roleId: form.roleId,
        branchId: form.branchId || null,
        isActive: form.isActive,
      };
      if (form.password) payload.password = form.password;
      if (editing) await api.patch(`/api/users/${editing.id}`, payload);
      else await api.post("/api/users", payload);
      toast(editing ? "User updated" : "User created", "success");
      setOpen(false);
      list.reload();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Failed to save";
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm) return;
    try {
      await api.delete(`/api/users/${confirm.id}`);
      toast("User deactivated", "success");
      setConfirm(null);
      list.reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<UserRow>[] = [
    { key: "name", header: "Name", render: (row) => <span className="font-medium">{row.name}</span> },
    { key: "email", header: "Email", render: (row) => row.email },
    { key: "role", header: "Role", render: (row) => <Badge tone="blue">{row.role.name}</Badge> },
    { key: "branch", header: "Branch", render: (row) => row.branch?.name ?? "—" },
    { key: "lastLoginAt", header: "Last login", render: (row) => (row.lastLoginAt ? formatDateTime(row.lastLoginAt) : "Never") },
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
        title="Users"
        description="Staff accounts and their roles"
        action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> New User</Button>}
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search users…" className="w-full sm:w-72" />
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No users yet" />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit user" : "New user"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <Field label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email" required><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label={editing ? "New password" : "Password"} required={!editing} hint={editing ? "Leave blank to keep the current password" : undefined}>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Role" required>
            <Select value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
              <option value="">Select a role</option>
              {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </Select>
          </Field>
          <Field label="Branch">
            <Select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
              <option value="">No branch</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </Select>
          </Field>
          <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Active
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Deactivate user"
        message={`Deactivate "${confirm?.name}"? They will no longer be able to sign in.`}
        confirmLabel="Deactivate"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
