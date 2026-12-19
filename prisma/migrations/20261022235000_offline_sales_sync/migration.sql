ALTER TABLE "Sale" ADD COLUMN "clientRequestId" TEXT;
ALTER TABLE "Sale" ADD COLUMN "syncReviewRequired" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "Sale_clientRequestId_key" ON "Sale"("clientRequestId");
