"use client";

import Link from "next/link";
import WalletBiometricsPanel from "@/app/components/wallet/WalletBiometricsPanel";

export default function WalletDevicePairingPage({ token }: { token: string }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E91E63]">CoachPlus wallet</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Pair a new device</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in to the same CoachPlus account as the device that displayed this QR code, then add fingerprint or face unlock.
          </p>
        </header>
        {!token && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            This pairing link is missing its code. Create a new QR code from Wallet security.
          </p>
        )}
        {token && <WalletBiometricsPanel pairingToken={token} pairingMode />}
        <Link href="/login" className="inline-block text-sm font-semibold text-[#E91E63] hover:underline">
          Sign in to CoachPlus
        </Link>
      </div>
    </main>
  );
}