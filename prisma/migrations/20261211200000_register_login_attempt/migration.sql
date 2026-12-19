CREATE TABLE "CashRegisterSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientRequestId" TEXT,
    "branchId" TEXT NOT NULL,
    "openedById" TEXT NOT NULL,
    "closedById" TEXT,
    "openingCash" INTEGER NOT NULL,
    "closingCash" INTEGER,
    "expectedCash" INTEGER,
    "difference" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" DATETIME,
    "note" TEXT,
    CONSTRAINT "CashRegisterSession_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "CashRegisterSession_clientRequestId_key"
  ON "CashRegisterSession"("clientRequestId");
CREATE INDEX "CashRegisterSession_branchId_status_openedAt_idx"
  ON "CashRegisterSession"("branchId", "status", "openedAt");

CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "ip" TEXT,
    "attemptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "LoginAttempt_email_attemptedAt_idx"
  ON "LoginAttempt"("email", "attemptedAt");
CREATE INDEX "LoginAttempt_ip_attemptedAt_idx"
  ON "LoginAttempt"("ip", "attemptedAt");
