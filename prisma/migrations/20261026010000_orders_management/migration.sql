ALTER TABLE "Sale" ADD COLUMN "fulfillmentStatus" TEXT;

CREATE TABLE "OrderStatusHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "saleId" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderStatusHistory_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderStatusHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "Sale_fulfillmentStatus_createdAt_idx" ON "Sale"("fulfillmentStatus", "createdAt");
CREATE INDEX "OrderStatusHistory_saleId_createdAt_idx" ON "OrderStatusHistory"("saleId", "createdAt");

UPDATE "Sale"
SET "fulfillmentStatus" = CASE
    WHEN "status" = 'VOID' THEN 'CANCELLED'
    ELSE 'COMPLETED'
END
WHERE "status" IN ('COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'VOID');

INSERT INTO "OrderStatusHistory" ("id", "saleId", "fromStatus", "toStatus", "userId", "createdAt")
SELECT 'legacy-order-' || "id", "id", NULL, "fulfillmentStatus", "userId", "createdAt"
FROM "Sale"
WHERE "fulfillmentStatus" IS NOT NULL;

INSERT OR IGNORE INTO "Permission" ("id", "key", "module", "action", "description")
VALUES
    ('orders-view-permission', 'orders.view', 'orders', 'view', 'View and search orders'),
    ('orders-update-permission', 'orders.update', 'orders', 'update', 'Update order fulfillment statuses');

INSERT OR IGNORE INTO "RolePermission" ("roleId", "permissionId")
SELECT rp."roleId", 'orders-view-permission'
FROM "RolePermission" rp
JOIN "Permission" p ON p."id" = rp."permissionId"
WHERE p."key" = 'sales.view';

INSERT OR IGNORE INTO "RolePermission" ("roleId", "permissionId")
SELECT rp."roleId", 'orders-update-permission'
FROM "RolePermission" rp
JOIN "Permission" p ON p."id" = rp."permissionId"
WHERE p."key" = 'sales.create';
