"use client";

import { useState } from "react";
import Link from "next/link";
import { useList } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Badge, Card, PageHeader, Pagination } from "@/components/ui";
import { DataTable, type Column } from "@/components/data";
import { formatDateTime } from "@/lib/format";

interface ReturnRow {
  id: string;
  reference: string;
  total: number;
  refundMethod: string;
  status: string;
  reason: string | null;
  createdAt: string;
  sale: { id: string; reference: string; customer: { name: string } | null };
  user: { name: string };
  branch: { name: string };
  _count: { items: number };
}

export default function ReturnsPage() {
  const [page, setPage] = useState(1);
  const list = useList<ReturnRow>("/api/returns", { page });

  const columns: Column<ReturnRow>[] = [
    { key: "reference", header: "Reference", render: (row) => <span className="font-medium">{row.reference}</span> },
    { key: "sale", header: "Original sale", render: (row) => <Link href={`/sales/${row.sale.id}`} className="text-brand-700 hover:underline">{row.sale.reference}</Link> },
    { key: "customer", header: "Customer", render: (row) => row.sale.customer?.name ?? "Walk-in" },
    { key: "items", header: "Items", render: (row) => row._count.items },
    { key: "refundMethod", header: "Refund", render: (row) => <Badge tone="blue">{row.refundMethod}</Badge> },
    { key: "total", header: "Amount", render: (row) => <span className="font-medium">-{formatCents(row.total)}</span> },
    { key: "user", header: "Processed by", render: (row) => row.user.name },
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Returns & Refunds" description="Processed returns are recorded here" />

      <Card>
        <DataTable
          columns={columns}
          rows={list.data}
          loading={list.loading}
          error={list.error}
          rowKey={(row) => row.id}
          emptyTitle="No returns yet"
          emptyDescription="Create a return from an individual sale's detail page."
        />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>
    </div>
  );
}
