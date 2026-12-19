import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    sale: { findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    purchase: { findFirst: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
    return: { findFirst: vi.fn() },
    expense: { findFirst: vi.fn(), update: vi.fn() },
    product: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    productVariant: { findMany: vi.fn(), update: vi.fn() },
    inventoryItem: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
    stockMovement: { create: vi.fn() },
  },
  parseJson: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ default: mocks.prisma }));
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
  ok: (data: unknown) => Response.json(data),
  created: (data: unknown) => Response.json(data, { status: 201 }),
  getPagination: () => ({ page: 1, pageSize: 20, skip: 0, take: 20 }),
  paginated: (data: unknown[], total: number, page: number, pageSize: number) => ({
    data,
    total,
    page,
    pageSize,
    totalPages: 1,
  }),
  handleError: (error: { message?: string; status?: number }) =>
    Response.json({ error: error.message }, { status: error.status ?? 500 }),
  parseJson: mocks.parseJson,
  requestMeta: () => ({ ip: null, userAgent: null }),
  resolveBranchId: (user: { branchId: string | null }) => user.branchId,
  withAuth: (_permission: string, handler: unknown) => handler,
}));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn() }));

import { PATCH as completeHeldSale } from "@/app/api/sales/[id]/route";
import { GET as getSale } from "@/app/api/sales/[id]/route";
import { GET as getSaleReceipt } from "@/app/api/sales/[id]/receipt/route";
import { GET as getPurchase } from "@/app/api/purchases/[id]/route";
import { POST as receivePurchase } from "@/app/api/purchases/[id]/receive/route";
import { GET as getReturn } from "@/app/api/returns/[id]/route";
import { PATCH as updateExpense } from "@/app/api/expenses/[id]/route";
import { GET as getProducts } from "@/app/api/products/route";
import { GET as getProduct } from "@/app/api/products/[id]/route";
import { PATCH as updateProduct } from "@/app/api/products/[id]/route";

const request = {
  nextUrl: { searchParams: new URLSearchParams() },
} as NextRequest;
const context = {
  user: {
    id: "staff-1",
    name: "Staff",
    email: "staff@example.invalid",
    roleId: "cashier",
    roleName: "Cashier",
    branchId: "branch-1",
    permissions: [
      "sales.create",
      "sales.view",
      "purchases.receive",
      "purchases.view",
      "returns.view",
      "expenses.update",
      "products.view",
      "inventory.view",
    ],
  },
  params: { id: "record-1" },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.$transaction.mockImplementation(
    async (operation: (tx: typeof mocks.prisma) => unknown) => operation(mocks.prisma),
  );
});

describe("transactional sale and purchase guards", () => {
  it("does not deduct stock when a held sale loses its conditional completion claim", async () => {
    mocks.parseJson.mockResolvedValue({ payments: [{ method: "CASH", amount: 100 }] });
    mocks.prisma.sale.findFirst.mockResolvedValue({
      id: "record-1",
      status: "HELD",
      total: 100,
      branchId: "branch-1",
      reference: "SALE-1",
      notes: null,
      items: [{ variantId: "variant-1", quantity: 1, name: "Item" }],
    });
    mocks.prisma.sale.updateMany.mockResolvedValue({ count: 0 });

    await expect(completeHeldSale(request, context)).rejects.toMatchObject({ status: 409 });
    expect(mocks.prisma.inventoryItem.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.stockMovement.create).not.toHaveBeenCalled();
  });

  it("does not update inventory when purchase receiving loses its conditional claim", async () => {
    mocks.prisma.purchase.findFirst.mockResolvedValue({
      id: "record-1",
      status: "DRAFT",
      branchId: "branch-1",
      items: [{ variantId: "variant-1", quantity: 1, unitCost: 50 }],
    });
    mocks.prisma.purchase.updateMany.mockResolvedValue({ count: 0 });

    await expect(receivePurchase(request, context)).rejects.toMatchObject({ status: 409 });
    expect(mocks.prisma.inventoryItem.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.stockMovement.create).not.toHaveBeenCalled();
  });

  it("scopes sale, purchase, return, expense, and receipt record access to the user's branch", async () => {
    mocks.prisma.sale.findFirst.mockResolvedValue(null);
    mocks.prisma.purchase.findFirst.mockResolvedValue(null);
    mocks.prisma.return.findFirst.mockResolvedValue(null);
    mocks.prisma.expense.findFirst.mockResolvedValue(null);

    expect((await getSale(request, context)).status).toBe(404);
    expect((await getSaleReceipt(request, context)).status).toBe(404);
    expect((await getPurchase(request, context)).status).toBe(404);
    await expect(getReturn(request, context)).rejects.toMatchObject({ status: 404 });
    await expect(updateExpense(request, context)).rejects.toMatchObject({ status: 404 });

    expect(mocks.prisma.sale.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { id: "record-1", branchId: "branch-1" } }),
    );
    expect(mocks.prisma.purchase.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "record-1", branchId: "branch-1" } }),
    );
    expect(mocks.prisma.return.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "record-1", branchId: "branch-1" } }),
    );
    expect(mocks.prisma.expense.findFirst).toHaveBeenCalledWith({
      where: { id: "record-1", branchId: "branch-1" },
    });
    expect(mocks.prisma.expense.update).not.toHaveBeenCalled();
    expect(mocks.prisma.sale.findFirst).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: "record-1", branchId: "branch-1" } }),
    );
  });

  it("limits product inventory to the assigned branch and respects inventory permission", async () => {
    const product = {
      id: "product-1",
      variants: [{
        id: "variant-1",
        sku: "SKU-1",
        inventory: [{ branchId: "branch-1", quantity: 7 }],
      }],
    };
    const requestForOtherBranch = {
      nextUrl: { searchParams: new URLSearchParams("branchId=branch-2") },
    } as NextRequest;
    mocks.prisma.product.findMany.mockResolvedValue([product]);
    mocks.prisma.product.count.mockResolvedValue(1);

    const listResponse = await getProducts(requestForOtherBranch, context);
    expect(mocks.prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          variants: expect.objectContaining({
            include: { inventory: { where: { branchId: "branch-1" } } },
          }),
        }),
      }),
    );
    expect(await listResponse.json()).toMatchObject({
      data: [{ variants: [{ inventory: [{ quantity: 7 }] }] }],
    });

    mocks.prisma.product.findUnique.mockResolvedValue(product);
    const detailResponse = await getProduct(requestForOtherBranch, context);
    expect(mocks.prisma.product.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          variants: expect.objectContaining({
            include: {
              inventory: expect.objectContaining({
                where: { branchId: "branch-1" },
              }),
            },
          }),
        }),
      }),
    );
    expect(await detailResponse.json()).toMatchObject({
      variants: [{ inventory: [{ quantity: 7 }] }],
    });

    const withoutInventoryPermission = {
      ...context,
      user: {
        ...context.user,
        permissions: context.user.permissions.filter((permission) => permission !== "inventory.view"),
      },
    };
    const restrictedResponse = await getProducts(request, withoutInventoryPermission);
    expect(await restrictedResponse.json()).toMatchObject({
      data: [{ inventoryVisible: false, variants: [{ inventory: [] }] }],
    });
    const restrictedDetail = await getProduct(request, withoutInventoryPermission);
    expect(await restrictedDetail.json()).toMatchObject({
      inventoryVisible: false,
      variants: [{ inventory: [] }],
    });
  });

  it("rejects a product update that references a variant owned by another product", async () => {
    mocks.parseJson.mockResolvedValue({
      variants: [{ id: "foreign-variant" }],
    });
    mocks.prisma.product.findUnique.mockResolvedValue({
      id: "product-1",
      variants: [{ id: "owned-variant" }],
    });

    await expect(updateProduct(request, context)).rejects.toMatchObject({ status: 404 });
    expect(mocks.prisma.productVariant.update).not.toHaveBeenCalled();
  });
});
