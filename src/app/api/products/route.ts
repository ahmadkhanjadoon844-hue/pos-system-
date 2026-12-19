import type { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { productCreateSchema } from "@/lib/validation";
import { ApiError, created, getPagination, ok, paginated, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";

async function assertIdentifiersAvailable(
  sku: string,
  barcodes: string[],
  excludeProductId?: string,
) {
  const skuOwner = await prisma.product.findFirst({
    where: { sku, ...(excludeProductId ? { id: { not: excludeProductId } } : {}) },
    select: { id: true },
  });
  if (skuOwner) throw new ApiError(409, `SKU "${sku}" is already in use`);
  const variantSkuOwner = await prisma.productVariant.findFirst({ where: { sku }, select: { id: true } });
  if (variantSkuOwner) throw new ApiError(409, `SKU "${sku}" is already in use`);

  if (barcodes.length > 0) {
    const [productHit, variantHit] = await Promise.all([
      prisma.product.findFirst({ where: { barcode: { in: barcodes } }, select: { barcode: true } }),
      prisma.productVariant.findFirst({ where: { barcode: { in: barcodes } }, select: { barcode: true } }),
    ]);
    if (productHit || variantHit) {
      throw new ApiError(409, `Barcode "${(productHit ?? variantHit)?.barcode}" is already in use`);
    }
  }
}

export const GET = withAuth("products.view", async (req: NextRequest, ctx) => {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const categoryId = sp.get("categoryId");
  const active = sp.get("isActive");
  const branchId = resolveBranchId(ctx.user, sp.get("branchId"));
  const canViewInventory = hasPermission(ctx.user.permissions, "inventory.view");

  const where = {
    ...(q
      ? {
          OR: [
            { name: { contains: q } },
            { sku: { contains: q } },
            { barcode: { contains: q } },
            { variants: { some: { OR: [{ sku: { contains: q } }, { barcode: { contains: q } }] } } },
          ],
        }
      : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(active ? { isActive: active === "true" } : {}),
  };

  const { page, pageSize, skip, take } = getPagination(sp);
  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        category: { select: { id: true, name: true } },
        taxRate: { select: { id: true, name: true, rate: true } },
        variants: {
          orderBy: { createdAt: "asc" },
          include: {
            inventory: branchId ? { where: { branchId } } : true,
          },
        },
      },
    }),
    prisma.product.count({ where }),
  ]);

  const data = canViewInventory
    ? products
    : products.map((product) => ({
        ...product,
        inventoryVisible: false,
        variants: product.variants.map((variant) => ({ ...variant, inventory: [] })),
      }));
  return ok(paginated(data, total, page, pageSize));
});

export const POST = withAuth("products.create", async (req, ctx) => {
  const input = await parseJson(req, productCreateSchema);
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  const canViewInventory = hasPermission(ctx.user.permissions, "inventory.view");
  const { variants, ...productData } = input;

  const barcodes = [productData.barcode, ...variants.map((v) => v.barcode)].filter(
    (b): b is string => Boolean(b),
  );
  const duplicateInPayload = barcodes.find((b, i) => barcodes.indexOf(b) !== i);
  if (duplicateInPayload) throw new ApiError(409, `Duplicate barcode "${duplicateInPayload}" in payload`);
  await assertIdentifiersAvailable(productData.sku, barcodes);

  const branches = await prisma.branch.findMany({ where: { isActive: true }, select: { id: true } });

  const product = await prisma.product.create({
    data: {
      ...productData,
      variants: {
        create: variants.map((variant) => ({
          name: variant.name,
          sku: variant.sku,
          barcode: variant.barcode,
          attributes: variant.attributes ? JSON.stringify(variant.attributes) : null,
          price: variant.price,
          cost: variant.cost,
          isActive: variant.isActive ?? true,
          inventory: {
            create: branches.map((branch) => ({
              branchId: branch.id,
              quantity: 0,
              reorderLevel: productData.lowStockAlert ?? 0,
            })),
          },
        })),
      },
    },
    include: {
      variants: {
        include: {
          inventory: branchId ? { where: { branchId } } : true,
        },
      },
      category: true,
      taxRate: true,
    },
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "CREATE",
    entity: "Product",
    entityId: product.id,
    after: { name: product.name, sku: product.sku, variants: product.variants.length },
    ...meta,
  });

  return created(canViewInventory
    ? product
    : {
        ...product,
        inventoryVisible: false,
        variants: product.variants.map((variant) => ({ ...variant, inventory: [] })),
      });
});
