-- Onboarding state for accounts created via self-service sign-up (email or
-- social login). Existing accounts default to true so nobody is forced
-- through onboarding after this migration.
ALTER TABLE "User" ADD COLUMN "onboardingComplete" BOOLEAN NOT NULL DEFAULT true;

-- Short-lived OAuth state shared between the redirect start, the provider
-- callback, and the Flutter app's polling endpoint.
CREATE TABLE "OAuthSession" (
    "state" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'app',
    "next" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "userId" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthSession_pkey" PRIMARY KEY ("state")
);

CREATE INDEX "OAuthSession_expiresAt_idx" ON "OAuthSession"("expiresAt");
CREATE INDEX "OAuthSession_userId_idx" ON "OAuthSession"("userId");

ALTER TABLE "OAuthSession" ADD CONSTRAINT "OAuthSession_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
