"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiAlertCircle, FiLock, FiShield } from "react-icons/fi";
import { startAuthentication } from "@simplewebauthn/browser";
import { WALLET_PASSCODE_LENGTH } from "@/app/lib/wallet-security-policy";

export default function WalletUnlockForm({
  basePath,
  nextPath,
  lockedOutUntil,
  hasBiometric,
}: {
  basePath: string;
  nextPath: string;
  lockedOutUntil: string | null;
  hasBiometric: boolean;
}) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [lockedUntil, setLockedUntil] = useState(lockedOutUntil);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/wallet/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (typeof payload.lockedOutUntil === "string") setLockedUntil(payload.lockedOutUntil);
        throw new Error(payload.message || "Unable to unlock your wallet.");
      }
      router.replace(nextPath);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to unlock your wallet.");
      setPasscode("");
    } finally {
      setSubmitting(false);
    }
  }

  async function unlockWithBiometric() {
    setSubmitting(true);
    setError("");
    try {
      const optionsResponse = await fetch("/api/wallet/biometrics/authentication-options", { method: "POST" });
      const optionsPayload = await optionsResponse.json().catch(() => ({}));
      if (!optionsResponse.ok) throw new Error(optionsPayload.message || "Unable to start biometric unlock.");
      const response = await startAuthentication({ optionsJSON: optionsPayload.options });
      const verifyResponse = await fetch("/api/wallet/biometrics/authenticate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response }),
      });
      const result = await verifyResponse.json().catch(() => ({}));
      if (!verifyResponse.ok) throw new Error(result.message || "Unable to unlock your wallet.");
      router.replace(nextPath);
      router.refresh();
    } catch (unlockError) {
      const webAuthnError = unlockError instanceof Error && unlockError.name === "NotAllowedError"
        ? "Biometric confirmation was cancelled or timed out. Try again or enter your passcode."
        : unlockError instanceof Error
          ? unlockError.message
          : "Unable to unlock with biometrics. Try again or enter your passcode.";
      setError(webAuthnError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-pink-50 text-[#E91E63]">
          <FiLock className="size-6" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">Wallet locked</h1>
        <p className="mt-1 text-sm text-slate-500">
          Enter your {WALLET_PASSCODE_LENGTH}-digit wallet passcode to view balances, deposits, payouts, and withdrawals.
        </p>

        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
            <FiAlertCircle className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Passcode
            <input
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern={`\\d{${WALLET_PASSCODE_LENGTH}}`}
              maxLength={WALLET_PASSCODE_LENGTH}
              value={passcode}
              onChange={(event) => setPasscode(event.target.value.replace(/\D/g, "").slice(0, WALLET_PASSCODE_LENGTH))}
              placeholder="••••••"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-center text-lg tracking-[0.5em] outline-none focus:border-[#E91E63]"
            />
          </label>
          <button
            type="submit"
            disabled={submitting || passcode.length !== WALLET_PASSCODE_LENGTH || Boolean(lockedUntil)}
            className="w-full rounded-xl bg-[#E91E63] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d81b60] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Unlocking…" : "Unlock wallet"}
          </button>
        </form>

        {hasBiometric && (
          <div className="mt-3">
            <button
              type="button"
              onClick={unlockWithBiometric}
              disabled={submitting || Boolean(lockedUntil)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Waiting for confirmation…" : "Unlock with fingerprint or face"}
            </button>
          </div>
        )}

        <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-[9.9px] text-slate-500">
          <p className="flex items-start gap-2">
            <FiShield className="mt-0.5 shrink-0 text-slate-400" />
            The wallet locks automatically after 10 minutes. Your passcode is separate from your account password.
          </p>
          <p>
            Forgot your passcode?{" "}
            <Link href={`${basePath}/security?reset=1`} className="font-semibold text-[#E91E63] hover:underline">
              Reset it with your account password
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
