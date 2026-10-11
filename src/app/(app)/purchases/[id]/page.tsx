"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client";
import { useFetch } from "@/lib/hooks";
import { formatCents } from "@/lib/money";
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingState, PageHeader } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { formatDateTime } from "@/lib/format";
import { useState } from "react";
import { PackageCheck } from "lucide-react";

interface PurchaseDetail {
  id: string;
  reference: string;
  status: string;
  notes: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  createdAt: string;
  receivedAt: string | null;
  supplier: { name: string; email: string | null; phone: string | null };
  branch: { name: string };
  user: { name: string };
  items: {
    id: string;
    quantity: number;
    unitCost: number;
    lineTotal: number;
    variant: { sku: string; name: string; product: { name: string } };
  }[];
}

export default function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<PurchaseDetail>(`/api/purchases/${id}`);
  const [receiving, setReceiving] = useState(false);

  async function receive() {
    setReceiving(true);
    try {
      await api.post(`/api/purchases/${id}/receive`);
      toast("Purchase received and stock updated", "success");
      reload();
      router.refresh();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to receive purchase", "error");
    } finally {
      setReceiving(false);
    }
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} />;
  if (!data) return null;

  const canReceive = data.status !== "RECEIVED" && data.status !== "CANCELLED";

  return (
    <div className="space-y-4">
      <PageHeader
        title={data.reference}
        description={`Created ${formatDateTime(data.createdAt)} by ${data.user.name}`}
        action={
          canReceive ? (
            <Button onClick={receive} loading={receiving}>
              <PackageCheck className="h-4 w-4" /> Receive Stock
            </Button>
          ) : (
            <Badge tone={data.status === "RECEIVED" ? "green" : "red"}>{data.status}</Badge>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Unit cost</th>
                  <th className="px-4 py-3 text-right">Line total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3">{item.variant.product.name}{item.variant.name !== "Default" ? ` · ${item.variant.name}` : ""}</td>
                    <td className="px-4 py-3 font-mono text-xs">{item.variant.sku}</td>
                    <td className="px-4 py-3 text-right">{item.quantity}</td>
                    <td className="px-4 py-3 text-right">{formatCents(item.unitCost)}</td>
                    <td className="px-4 py-3 text-right">{formatCents(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Summary" />
            <CardBody className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatCents(data.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Discount</span><span>-{formatCents(data.discount)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{formatCents(data.tax)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold"><span>Total</span><span>{formatCents(data.total)}</span></div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Supplier" />
            <CardBody className="space-y-1 text-sm">
              <p className="font-medium text-slate-800">{data.supplier.name}</p>
              <p className="text-slate-500">{data.supplier.email ?? "—"}</p>
              <p className="text-slate-500">{data.supplier.phone ?? "—"}</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Meta" />
            <CardBody className="space-y-1 text-sm">
              <p><span className="text-slate-500">Branch:</span> {data.branch.name}</p>
              <p><span className="text-slate-500">Status:</span> {data.status}</p>
              <p><span className="text-slate-500">Received:</span> {data.receivedAt ? formatDateTime(data.receivedAt) : "—"}</p>
              {data.notes && <p><span className="text-slate-500">Notes:</span> {data.notes}</p>}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
