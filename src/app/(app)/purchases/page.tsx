"use client";

import { useState } from "react";
import Link from "next/link";
import { useList } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Badge, Button, Card, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { formatDate } from "@/lib/format";
import { PURCHASE_STATUSES } from "@/lib/constants";
import { Plus } from "lucide-react";

interface Purchase {
  id: string;
  reference: string;
  status: string;
  total: number;
  createdAt: string;
  receivedAt: string | null;
  supplier: { id: string; name: string };
  branch: { id: string; name: string };
  user: { id: string; name: string };
  _count: { items: number };
}

function tone(status: string) {
  if (status === "RECEIVED") return "green" as const;
  if (status === "CANCELLED") return "red" as const;
  if (status === "ORDERED") return "blue" as const;
  return "gray" as const;
}

export default function PurchasesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Purchase>("/api/purchases", { q, status, page });

  const columns: Column<Purchase>[] = [
    { key: "reference", header: "Reference", render: (row) => <Link href={`/purchases/${row.id}`} className="font-medium text-brand-700 hover:underline">{row.reference}</Link> },
    { key: "supplier", header: "Supplier", render: (row) => row.supplier.name },
    { key: "branch", header: "Branch", render: (row) => row.branch.name },
    { key: "items", header: "Items", render: (row) => row._count.items },
    { key: "status", header: "Status", render: (row) => <Badge tone={tone(row.status)}>{row.status}</Badge> },
    { key: "total", header: "Total", render: (row) => formatCents(row.total) },
    { key: "createdAt", header: "Created", render: (row) => formatDate(row.createdAt) },
    { key: "receivedAt", header: "Received", render: (row) => (row.receivedAt ? formatDate(row.receivedAt) : "—") },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Purchases"
        description="Purchase orders and stock receiving"
        action={
          <Link href="/purchases/new">
            <Button><Plus className="h-4 w-4" /> New Purchase</Button>
          </Link>
        }
      />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by reference or supplier…" className="w-full sm:w-80" />
            <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-44">
              <option value="">All statuses</option>
              {PURCHASE_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
            </Select>
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No purchases yet" emptyDescription="Create a purchase order to restock inventory." />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>
    </div>
  );
}
