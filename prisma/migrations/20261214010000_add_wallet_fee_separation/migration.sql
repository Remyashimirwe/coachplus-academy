ALTER TABLE "PlatformWallet"
ADD COLUMN "feeBalance" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "WalletTransaction"
ADD COLUMN "pawaPayProcessingFeeAmount" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "developerCommissionAmount" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "developerCommissionRateBps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "pawaPayProcessingFeeRateBps" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "DeveloperCommissionLedger" (
    "id" TEXT NOT NULL,
    "walletTransactionId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeveloperCommissionLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeveloperCommissionLedger_walletTransactionId_key"
ON "DeveloperCommissionLedger"("walletTransactionId");

CREATE INDEX "DeveloperCommissionLedger_createdAt_idx"
ON "DeveloperCommissionLedger"("createdAt");

ALTER TABLE "DeveloperCommissionLedger"
ADD CONSTRAINT "DeveloperCommissionLedger_walletTransactionId_fkey"
FOREIGN KEY ("walletTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "LedgerAccount" ("code", "type", "label") VALUES
    ('PLATFORM_CASH_FEE_HOLDING', 'ASSET', 'Platform cash held for payment fees'),
    ('DEVELOPER_COMMISSION_PAYABLE', 'LIABILITY', 'Developer commission payable'),
    ('PAWAPAY_PROCESSING_FEE_PAYABLE', 'LIABILITY', 'PawaPay processing fee payable');