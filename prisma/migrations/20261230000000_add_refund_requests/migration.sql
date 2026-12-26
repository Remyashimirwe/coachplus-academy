-- Monetary refund requests with admin approval and an audit trail.
-- Additive only: creates two new tables and does not change existing rows.

-- CreateTable
CREATE TABLE "RefundRequest" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "walletTransactionId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "decisionNote" TEXT NOT NULL DEFAULT '',
    "decidedByUserId" INTEGER,
    "pawaRefundId" TEXT,
    "pawaStatus" TEXT,
    "failureMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundRequestEvent" (
    "id" SERIAL NOT NULL,
    "refundRequestId" INTEGER NOT NULL,
    "actorUserId" INTEGER,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefundRequestEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RefundRequest_pawaRefundId_key" ON "RefundRequest"("pawaRefundId");

-- CreateIndex
CREATE INDEX "RefundRequest_studentId_status_idx" ON "RefundRequest"("studentId", "status");

-- CreateIndex
CREATE INDEX "RefundRequest_status_createdAt_idx" ON "RefundRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "RefundRequest_walletTransactionId_idx" ON "RefundRequest"("walletTransactionId");

-- CreateIndex
CREATE INDEX "RefundRequestEvent_refundRequestId_createdAt_idx" ON "RefundRequestEvent"("refundRequestId", "createdAt");

-- AddForeignKey
ALTER TABLE "RefundRequestEvent" ADD CONSTRAINT "RefundRequestEvent_refundRequestId_fkey" FOREIGN KEY ("refundRequestId") REFERENCES "RefundRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
