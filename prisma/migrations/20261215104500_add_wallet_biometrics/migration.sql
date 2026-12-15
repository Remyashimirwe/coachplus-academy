-- Wallet biometrics (WebAuthn) and QR device pairing.

CREATE TABLE "WalletCredential" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT NOT NULL DEFAULT '',
    "deviceLabel" TEXT NOT NULL DEFAULT '',
    "deviceType" TEXT NOT NULL DEFAULT 'singleDevice',
    "backedUp" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(6),
    CONSTRAINT "WalletCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletCredential_credentialId_key"
ON "WalletCredential"("credentialId");

CREATE INDEX "WalletCredential_userId_idx"
ON "WalletCredential"("userId");

ALTER TABLE "WalletCredential"
ADD CONSTRAINT "WalletCredential_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WalletDevicePairing" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletDevicePairing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletDevicePairing_tokenHash_key"
ON "WalletDevicePairing"("tokenHash");

CREATE INDEX "WalletDevicePairing_userId_idx"
ON "WalletDevicePairing"("userId");

ALTER TABLE "WalletDevicePairing"
ADD CONSTRAINT "WalletDevicePairing_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
