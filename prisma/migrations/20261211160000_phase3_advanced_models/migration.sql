ALTER TABLE "User" ADD COLUMN "activeBranchId" TEXT;

CREATE TABLE "StockTransfer" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL,
  "clientRequestId" TEXT,
  "fromBranchId" TEXT NOT NULL,
  "toBranchId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'COMPLETED',
  "note" TEXT,
  "userId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockTransfer_fromBranchId_fkey" FOREIGN KEY ("fromBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StockTransfer_toBranchId_fkey" FOREIGN KEY ("toBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StockTransfer_reference_key" ON "StockTransfer"("reference");
CREATE UNIQUE INDEX "StockTransfer_clientRequestId_key" ON "StockTransfer"("clientRequestId");
CREATE INDEX "StockTransfer_fromBranchId_idx" ON "StockTransfer"("fromBranchId");
CREATE INDEX "StockTransfer_toBranchId_idx" ON "StockTransfer"("toBranchId");
CREATE INDEX "StockTransfer_createdAt_idx" ON "StockTransfer"("createdAt");

CREATE TABLE "StockTransferItem" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "transferId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "quantity" REAL NOT NULL,
  CONSTRAINT "StockTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "StockTransferItem_transferId_idx" ON "StockTransferItem"("transferId");
CREATE INDEX "StockTransferItem_variantId_idx" ON "StockTransferItem"("variantId");

CREATE TABLE "InventoryBatch" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "branchId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "batchNo" TEXT NOT NULL,
  "quantity" REAL NOT NULL,
  "expiryDate" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "InventoryBatch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "InventoryBatch_branch_variant_batch_key" ON "InventoryBatch"("branchId","variantId","batchNo");
CREATE INDEX "InventoryBatch_expiryDate_idx" ON "InventoryBatch"("expiryDate");

CREATE TABLE "Attendance" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "clockIn" DATETIME NOT NULL,
  "clockOut" DATETIME,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Attendance_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Attendance_userId_clockIn_idx" ON "Attendance"("userId","clockIn");
CREATE INDEX "Attendance_branchId_clockIn_idx" ON "Attendance"("branchId","clockIn");

CREATE TABLE "Shift" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "branchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "startsAt" DATETIME NOT NULL,
  "endsAt" DATETIME NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Shift_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Shift_branchId_startsAt_idx" ON "Shift"("branchId","startsAt");
CREATE INDEX "Shift_userId_startsAt_idx" ON "Shift"("userId","startsAt");

CREATE TABLE "CashReconciliation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "branchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "periodStart" DATETIME NOT NULL,
  "periodEnd" DATETIME NOT NULL,
  "expectedCash" INTEGER NOT NULL,
  "countedCash" INTEGER NOT NULL,
  "difference" INTEGER NOT NULL,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CashReconciliation_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "CashReconciliation_branchId_periodStart_idx" ON "CashReconciliation"("branchId","periodStart");

CREATE TABLE "SupplierPayment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "supplierId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "purchaseId" TEXT,
  "amount" INTEGER NOT NULL,
  "method" TEXT NOT NULL,
  "reference" TEXT,
  "clientRequestId" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "SupplierPayment_clientRequestId_key" ON "SupplierPayment"("clientRequestId");
CREATE INDEX "SupplierPayment_supplierId_idx" ON "SupplierPayment"("supplierId");
CREATE INDEX "SupplierPayment_branchId_idx" ON "SupplierPayment"("branchId");
CREATE INDEX "SupplierPayment_purchaseId_idx" ON "SupplierPayment"("purchaseId");

CREATE TABLE "Subscription" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "businessName" TEXT NOT NULL,
  "plan" TEXT NOT NULL DEFAULT 'TRIAL',
  "status" TEXT NOT NULL DEFAULT 'TRIAL',
  "trialEndsAt" DATETIME,
  "expiresAt" DATETIME,
  "licenseKey" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "Subscription_licenseKey_key" ON "Subscription"("licenseKey");
CREATE INDEX "Subscription_status_expiresAt_idx" ON "Subscription"("status","expiresAt");
