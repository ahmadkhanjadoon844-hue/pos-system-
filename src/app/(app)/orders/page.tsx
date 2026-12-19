"use client";

import { useState } from "react";
import Link from "next/link";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/constants";
import { orderStatusLabel } from "@/lib/orders";
import { useList } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, Input, PageHeader, Pagination, Select } from "@/components/ui";
import { DataTable, SearchInput, Toolbar, type Column } from "@/components/data";

interface Order {
  id: string;
  reference: string;
  fulfillmentStatus: OrderStatus;
  total: number;
  createdAt: string;
  customer: { id: string; name: string; phone: string | null } | null;
  branch: { id: string; name: string };
  user: { id: string; name: string };
  _count: { items: number; orderStatusHistory: number };
}

function statusTone(status: OrderStatus) {
  if (status === "COMPLETED" || status === "DELIVERED") return "green" as const;
  if (status === "CANCELLED") return "red" as const;
  if (status === "PENDING") return "amber" as const;
  if (status === "OUT_FOR_DELIVERY") return "purple" as const;
  return "blue" as const;
}

export default function OrdersPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const list = useList<Order>("/api/orders", { q, status, from, to, page });

  const columns: Column<Order>[] = [
    {
      key: "reference",
      header: "Order",
      render: (row) => (
        <Link href={`/orders/${row.id}`} className="font-semibold text-brand-700 hover:underline">
          {row.reference}
        </Link>
      ),
    },
    { key: "customer", header: "Customer", render: (row) => <div><p>{row.customer?.name ?? "Walk-in"}</p>{row.customer?.phone && <p className="text-xs text-slate-400">{row.customer.phone}</p>}</div> },
    { key: "branch", header: "Branch", render: (row) => row.branch.name },
    { key: "items", header: "Items", render: (row) => row._count.items },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.fulfillmentStatus)}>{orderStatusLabel(row.fulfillmentStatus)}</Badge> },
    { key: "total", header: "Total", render: (row) => <span className="font-medium">{formatCents(row.total)}</span> },
    { key: "history", header: "History", render: (row) => row._count.orderStatusHistory },
    { key: "createdAt", header: "Date", render: (row) => formatDateTime(row.createdAt) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Orders" description="Track fulfillment from pending through delivery and completion." />
      <Card>
        <div className="border-b border-slate-200 p-4">
          <Toolbar>
            <SearchInput value={q} onChange={(value) => { setQ(value); setPage(1); }} placeholder="Order, customer, or phone..." className="w-full sm:w-80" />
            <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="sm:w-52" aria-label="Filter orders by status">
              <option value="">All order statuses</option>
              {ORDER_STATUSES.map((item) => <option key={item} value={item}>{orderStatusLabel(item)}</option>)}
            </Select>
            <Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="sm:w-44" aria-label="Orders from date" />
            <Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="sm:w-44" aria-label="Orders to date" />
          </Toolbar>
        </div>
        <DataTable
          columns={columns}
          rows={list.data}
          loading={list.loading}
          error={list.error}
          rowKey={(row) => row.id}
          emptyTitle="No orders found"
          emptyDescription="Completed bills from the POS appear here as orders."
        />
        {list.data.length > 0 && <Pagination page={list.page} totalPages={list.totalPages} total={list.total} onChange={setPage} />}
      </Card>
    </div>
  );
}
