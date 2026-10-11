"use client";

import { useMemo, useState } from "react";
import { api, ApiClientError } from "@/lib/client";
import { useFetch } from "@/lib/hooks";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Textarea } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { useToast } from "@/components/Toast";
import { Plus, Pencil, Trash2 } from "lucide-react";

interface Role {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

interface Permission {
  id: string;
  key: string;
  module: string;
  action: string;
  description: string;
}

export default function RolesPage() {
  const { toast } = useToast();
  const { data: roles, loading, error, reload } = useFetch<Role[]>("/api/roles");
  const { data: permissions } = useFetch<Permission[]>("/api/permissions");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Role | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const permission of permissions ?? []) {
      const list = map.get(permission.module) ?? [];
      list.push(permission);
      map.set(permission.module, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [permissions]);

  function openCreate() {
    setEditing(null);
    setName("");
    setDescription("");
    setSelected([]);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(role: Role) {
    setEditing(role);
    setName(role.name);
    setDescription(role.description ?? "");
    setSelected(role.permissions);
    setFormError(null);
    setOpen(true);
  }

  function toggle(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function toggleModule(modulePermissions: Permission[], checked: boolean) {
    const keys = modulePermissions.map((p) => p.key);
    setSelected((prev) => (checked ? Array.from(new Set([...prev, ...keys])) : prev.filter((k) => !keys.includes(k))));
  }

  async function save() {
    setFormError(null);
    if (!name.trim()) {
      setFormError("Name is required");
      return;
    }
    setSaving(true);
    try {
      const payload = { name, description: description || null, permissions: selected };
      if (editing) await api.patch(`/api/roles/${editing.id}`, payload);
      else await api.post("/api/roles", payload);
      toast(editing ? "Role updated" : "Role created", "success");
      setOpen(false);
      reload();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Failed to save";
      setFormError(message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm) return;
    try {
      await api.delete(`/api/roles/${confirm.id}`);
      toast("Role deleted", "success");
      setConfirm(null);
      reload();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to delete", "error");
      setConfirm(null);
    }
  }

  const columns: Column<Role>[] = [
    { key: "name", header: "Role", render: (row) => <div className="flex items-center gap-2"><span className="font-medium">{row.name}</span>{row.isSystem && <Badge tone="purple">System</Badge>}</div> },
    { key: "description", header: "Description", render: (row) => row.description ?? "—" },
    { key: "permissions", header: "Permissions", render: (row) => row.permissions.length },
    { key: "users", header: "Users", render: (row) => row.userCount },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <button onClick={() => openEdit(row)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Edit"><Pencil className="h-4 w-4" /></button>
          <button onClick={() => setConfirm(row)} disabled={row.isSystem} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roles & Permissions"
        description="Control what each role can do"
        action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> New Role</Button>}
      />

      <Card>
        <DataTable columns={columns} rows={roles ?? []} loading={loading} error={error} rowKey={(row) => row.id} emptyTitle="No roles" />
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit role: ${editing.name}` : "New role"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={editing?.name === "Admin"}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
          {editing?.name === "Admin" ? (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              The Admin role always has every permission and cannot be modified.
            </p>
          ) : (
            <>
              <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Description"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-800">Permissions</p>
                {grouped.map(([module, perms]) => {
                  const allChecked = perms.every((p) => selected.includes(p.key));
                  return (
                    <div key={module} className="rounded-lg border border-slate-200 p-3">
                      <label className="flex items-center gap-2 text-sm font-medium capitalize text-slate-700">
                        <input type="checkbox" checked={allChecked} onChange={(e) => toggleModule(perms, e.target.checked)} />
                        {module}
                      </label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {perms.map((permission) => (
                          <label key={permission.key} className="flex items-center gap-2 text-sm text-slate-600">
                            <input type="checkbox" checked={selected.includes(permission.key)} onChange={() => toggle(permission.key)} />
                            {permission.action}
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete role"
        message={`Delete the "${confirm?.name}" role? Roles assigned to users cannot be deleted.`}
        confirmLabel="Delete"
        onConfirm={remove}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
