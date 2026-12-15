-- Wallet protection: passcode (PIN) + password re-authentication.
-- Additive only: existing accounts keep working and are prompted to set a
-- passcode the next time they open the wallet.

ALTER TABLE "User"
ADD COLUMN "walletPasscodeHash" TEXT,
ADD COLUMN "walletPasscodeUpdatedAt" TIMESTAMPTZ(6),
ADD COLUMN "walletFailedPasscodeAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "walletLockedUntil" TIMESTAMPTZ(6);

CREATE TABLE "WalletSecurityEvent" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "ipHash" VARCHAR(64),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletSecurityEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WalletSecurityEvent_userId_createdAt_idx"
ON "WalletSecurityEvent"("userId", "createdAt");

CREATE INDEX "WalletSecurityEvent_createdAt_idx"
ON "WalletSecurityEvent"("createdAt");

ALTER TABLE "WalletSecurityEvent"
ADD CONSTRAINT "WalletSecurityEvent_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
