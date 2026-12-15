-- Server-side revocation for wallet unlock cookies.
-- Locking the wallet, changing the passcode, or changing the password
-- increments this counter, so any unlock token issued earlier stops working
-- immediately instead of staying valid until it expires.

ALTER TABLE "User"
ADD COLUMN "walletSessionVersion" INTEGER NOT NULL DEFAULT 0;
