ALTER TABLE "Return" ADD COLUMN "clientRequestId" TEXT;

CREATE UNIQUE INDEX "Return_clientRequestId_key" ON "Return"("clientRequestId");
