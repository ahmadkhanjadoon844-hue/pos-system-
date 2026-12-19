"use client";

import { useState } from "react";
import Link from "next/link";
import { useList } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Badge, Card, Input, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";
import { formatDateTime } from "@/lib/format";
import { SALE_STATUSES } from "@/lib/constants";

interface Sale {
  id: string;
  reference: string;
  status: string;
  syncReviewRequired: boolean;
  total: number;
  createdAt: string;
  customer: { id: string; name: string } | null;
  user: { id: string; name: string };
  branch: { id: string; name: string };
  _count: { items: number };
}

function tone(status: string) {
  if (status === "COMPLETED") return "green" as const;
  if (status === "HELD") return "amber" as const;
  if (status === "REFUNDED") return "purple" as const;
  if (status === "PARTIALLY_REFUNDED") return "blue" as const;
  return "red" as const;
}

export default function SalesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Sale>("/api/sales", { q, status, from, to, page });

  const columns: Column<Sale>[] = [
    { key: "reference", header: "Reference", render: (row) => <Link href={`/sales/${row.id}`} className="font-medium text-brand-700 hover:underline">{row.reference}</Link> },
    { key: "customer", header: "Customer", render: (row) => row.customer?.name ?? "Walk-in" },
    { key: "user", header: "Cashier", render: (row) => row.user.name },
    { key: "branch", header: "Branch", render: (row) => row.branch.name },
    { key: "items", header: "Items", render: (row) => row._count.items },
    { key: "status", header: "Status", render: (row) => <Badge tone={tone(row.status)}>{row.status}</Badge> },
    {
      key: "stockReview",
      header: "Offline sync",
      render: (row) => row.syncReviewRequired
        ? <Badge tone="amber">Stock review</Badge>
        : "—",
    },
    { key: "total", header: "Total", render: (row) => <span className="font-medium">{formatCents(row.total)}</span> },
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Sales" description="Sales history and receipts" />

      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by reference or customer…" className="w-full sm:w-80" />
            <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-48">
              <option value="">All statuses</option>
              {SALE_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
            </Select>
            <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="sm:w-44" />
            <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="sm:w-44" />
          </Toolbar>
        </div>
        <DataTable columns={columns} rows={list.data} loading={list.loading} error={list.error} rowKey={(row) => row.id} emptyTitle="No sales yet" emptyDescription="Sales made in the POS will appear here." />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>
    </div>
  );
}
