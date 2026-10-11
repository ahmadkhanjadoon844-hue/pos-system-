"use client";

import { useState } from "react";
import { useList } from "@/lib/hooks";
import { Badge, Button, Card, Modal, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { formatDateTime } from "@/lib/format";

interface AuditRow {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  userEmail: string | null;
  before: string | null;
  after: string | null;
  ip: string | null;
  createdAt: string;
}

function tone(action: string) {
  if (action === "DELETE" || action === "LOGOUT") return "red" as const;
  if (action === "CREATE" || action === "LOGIN") return "green" as const;
  if (action === "ADJUST" || action === "REFUND") return "amber" as const;
  return "blue" as const;
}

export default function AuditLogsPage() {
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<AuditRow>("/api/audit-logs", { entity, action, page });
  const [detail, setDetail] = useState<AuditRow | null>(null);

  const columns: Column<AuditRow>[] = [
    { key: "createdAt", header: "Timestamp", render: (row) => formatDateTime(row.createdAt) },
    { key: "action", header: "Action", render: (row) => <Badge tone={tone(row.action)}>{row.action}</Badge> },
    { key: "entity", header: "Entity", render: (row) => row.entity },
    { key: "entityId", header: "Record", render: (row) => <span className="font-mono text-xs">{row.entityId ?? "—"}</span> },
    { key: "userEmail", header: "Actor", render: (row) => row.userEmail ?? "system" },
    { key: "ip", header: "IP", render: (row) => row.ip ?? "—" },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <Button size="sm" variant="ghost" onClick={() => setDetail(row)}>Details</Button>
      ),
    },
  ];

  const entities = Array.from(new Set(list.data.map((row) => row.entity)));

  return (
    <div className="space-y-4">
      <PageHeader title="Audit Logs" description="A record of important system actions" />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <Select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} className="sm:w-48">
            <option value="">All entities</option>
            {entities.map((item) => <option key={item} value={item}>{item}</option>)}
          </Select>
          <Select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} className="sm:w-40">
            <option value="">All actions</option>
            {["LOGIN", "LOGOUT", "CREATE", "UPDATE", "DELETE", "ADJUST", "SALE", "RECEIVE", "REFUND"].map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </Select>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No audit entries" />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title="Audit entry" size="lg">
        {detail && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <p><span className="text-slate-500">Action:</span> {detail.action}</p>
              <p><span className="text-slate-500">Entity:</span> {detail.entity}</p>
              <p><span className="text-slate-500">Record:</span> {detail.entityId ?? "—"}</p>
              <p><span className="text-slate-500">Actor:</span> {detail.userEmail ?? "system"}</p>
              <p><span className="text-slate-500">IP:</span> {detail.ip ?? "—"}</p>
              <p><span className="text-slate-500">Time:</span> {formatDateTime(detail.createdAt)}</p>
            </div>
            {detail.before && (
              <div>
                <p className="mb-1 font-medium text-slate-700">Before</p>
                <pre className="overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  {JSON.stringify(JSON.parse(detail.before), null, 2)}
                </pre>
              </div>
            )}
            {detail.after && (
              <div>
                <p className="mb-1 font-medium text-slate-700">After</p>
                <pre className="overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  {JSON.stringify(JSON.parse(detail.after), null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
