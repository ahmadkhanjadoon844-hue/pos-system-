import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { ApiError, resolveBranchId, withAuth } from "@/lib/api";
import { REPORTABLE_SALE_STATUS } from "@/lib/constants";
import { parseRange } from "@/lib/reports";

function csv(rows: (string | number | null)[][]): string {
  return rows.map((row) =>
    row.map((value) => {
      const text = value === null ? "" : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    }).join(","),
  ).join("\r\n");
}

export const GET = withAuth("reports.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") ?? "sales";
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"), "branches.update");
  const { from, to } = parseRange(sp, 30);
  const scope = branchId ? { branchId } : {};

  if (type === "inventory") {
    const rows = await prisma.inventoryItem.findMany({
      where: scope,
      include: { variant: { include: { product: true } } },
      orderBy: { variant: { product: { name: "asc" } } },
    });
    const body = csv([
      ["Product", "SKU", "Barcode", "Branch", "Quantity", "Reorder Level", "Cost", "Retail"],
      ...rows.map((row) => [
        row.variant.product.name,
        row.variant.sku,
        row.variant.barcode,
        row.branchId,
        row.quantity,
        row.reorderLevel,
        row.variant.cost,
        row.variant.price,
      ]),
    ]);
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="inventory.csv"',
      },
    });
  }

  if (type === "sales") {
    const sales = await prisma.sale.findMany({
      where: {
        ...scope,
        status: { in: [...REPORTABLE_SALE_STATUS] },
        createdAt: { gte: from, lte: to },
      },
      include: { customer: true, user: true, branch: true },
      orderBy: { createdAt: "desc" },
    });
    const body = csv([
      ["Reference", "Date", "Branch", "Cashier", "Customer", "Status", "Subtotal", "Discount", "Tax", "Total", "Paid"],
      ...sales.map((sale) => [
        sale.reference,
        sale.createdAt.toISOString(),
        sale.branch.name,
        sale.user.name,
        sale.customer?.name ?? "Walk-in",
        sale.status,
        sale.subtotal,
        sale.discountTotal,
        sale.taxTotal,
        sale.total,
        sale.paidTotal,
      ]),
    ]);
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="sales.csv"',
      },
    });
  }

  throw new ApiError(400, "Unsupported export type");
});
