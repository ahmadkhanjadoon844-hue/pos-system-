ALTER TABLE "Sale" ADD COLUMN "creditDueAt" DATETIME;
ALTER TABLE "Return" ADD COLUMN "creditApplied" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Payment" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'SALE';
ALTER TABLE "Payment" ADD COLUMN "clientRequestId" TEXT;
ALTER TABLE "Payment" ADD COLUMN "collectedById" TEXT;
ALTER TABLE "Payment" ADD COLUMN "receiptReference" TEXT;
ALTER TABLE "Payment" ADD COLUMN "balanceAfter" INTEGER;

CREATE UNIQUE INDEX "Payment_clientRequestId_key" ON "Payment"("clientRequestId");
CREATE UNIQUE INDEX "Payment_receiptReference_key" ON "Payment"("receiptReference");
CREATE INDEX "Payment_type_createdAt_idx" ON "Payment"("type", "createdAt");
