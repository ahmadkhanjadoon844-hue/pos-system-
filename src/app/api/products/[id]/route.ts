import prisma from "@/lib/db";
import { productUpdateSchema } from "@/lib/validation";
import { ApiError, handleError, ok, parseJson, requestMeta, resolveBranchId, withAuth } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";

export const GET = withAuth("products.view", async (req, ctx) => {
  try {
    const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
    const canViewInventory = hasPermission(ctx.user.permissions, "inventory.view");
    const product = await prisma.product.findUnique({
      where: { id: ctx.params.id },
      include: {
        category: true,
        taxRate: true,
        variants: {
          orderBy: { createdAt: "asc" },
          include: {
            inventory: {
              ...(branchId ? { where: { branchId } } : {}),
              include: { branch: { select: { id: true, name: true } } },
            },
          },
        },
      },
    });
    if (!product) throw new ApiError(404, "Product not found");
    return ok(canViewInventory
      ? product
      : {
          ...product,
            inventoryVisible: false,
            variants: product.variants.map((variant) => ({ ...variant, inventory: [] })),
        });
  } catch (error) {
    return handleError(error);
  }
});

export const PATCH = withAuth("products.update", async (req, ctx) => {
  const input = await parseJson(req, productUpdateSchema);
  const branchId = resolveBranchId(ctx.user, req.nextUrl.searchParams.get("branchId"));
  const canViewInventory = hasPermission(ctx.user.permissions, "inventory.view");
  const existing = await prisma.product.findUnique({
    where: { id: ctx.params.id },
    include: { variants: true },
  });
  if (!existing) throw new ApiError(404, "Product not found");

  const { variants, ...productData } = input;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id: ctx.params.id }, data: productData });

    if (variants) {
      const keepIds: string[] = [];
      for (const variant of variants) {
        if (variant.id) {
          if (!existing.variants.some((current) => current.id === variant.id)) {
            throw new ApiError(404, "Product variant not found for this product");
          }
          const row = await tx.productVariant.update({
            where: { id: variant.id },
            data: {
              name: variant.name,
              sku: variant.sku,
              barcode: variant.barcode,
              attributes: variant.attributes ? JSON.stringify(variant.attributes) : null,
              price: variant.price,
              cost: variant.cost,
              isActive: variant.isActive ?? true,
            },
          });
          // Keep reorder level in sync with the product's low-stock alert.
          if (productData.lowStockAlert !== undefined) {
            await tx.inventoryItem.updateMany({
              where: { variantId: row.id },
              data: { reorderLevel: productData.lowStockAlert },
            });
          }
          keepIds.push(row.id);
        } else {
          const branches = await tx.branch.findMany({
            where: { isActive: true },
            select: { id: true },
          });
          const created = await tx.productVariant.create({
            data: {
              productId: ctx.params.id,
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
                  reorderLevel: productData.lowStockAlert ?? existing.lowStockAlert,
                })),
              },
            },
          });
          keepIds.push(created.id);
        }
      }
      // Deactivate variants that were removed (keeps sale history intact).
      await tx.productVariant.updateMany({
        where: { productId: ctx.params.id, id: { notIn: keepIds } },
        data: { isActive: false },
      });
    }

    return tx.product.findUniqueOrThrow({
      where: { id: ctx.params.id },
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
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "UPDATE",
    entity: "Product",
    entityId: updated.id,
    before: { name: existing.name, sku: existing.sku, isActive: existing.isActive },
    after: { name: updated.name, sku: updated.sku, isActive: updated.isActive },
    ...meta,
  });

  return ok(canViewInventory
    ? updated
    : {
        ...updated,
        inventoryVisible: false,
        variants: updated.variants.map((variant) => ({ ...variant, inventory: [] })),
      });
});

export const DELETE = withAuth("products.delete", async (req, ctx) => {
  const existing = await prisma.product.findUnique({ where: { id: ctx.params.id } });
  if (!existing) throw new ApiError(404, "Product not found");

  // Soft delete: preserves sales/purchase history that references variants.
  await prisma.product.update({
    where: { id: ctx.params.id },
    data: { isActive: false },
  });

  const meta = requestMeta(req);
  await writeAuditLog({
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "DELETE",
    entity: "Product",
    entityId: ctx.params.id,
    before: { name: existing.name, sku: existing.sku },
    ...meta,
  });

  return ok({ success: true });
});
