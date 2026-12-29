"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { FiAlertCircle, FiCheckCircle, FiShield, FiSmartphone, FiTrash2 } from "react-icons/fi";

type WalletCredential = {
  id: string;
  deviceLabel: string;
  deviceType: string;
  createdAt: string;
  lastUsedAt: string | null;
};

type PairingCode = {
  url: string;
  qrDataUrl: string;
  expiresAt: string;
};

function clientWebAuthnError(error: unknown, fallback: string) {
  if (error instanceof Error) {
    if (error.name === "NotAllowedError") return "The biometric confirmation was cancelled or timed out. Try again.";
    if (error.name === "SecurityError") return "Biometric unlock requires a secure HTTPS connection.";
    if (error.name === "NotSupportedError") return "This browser or device does not support fingerprint or face unlock.";
    return error.message || fallback;
  }
  return fallback;
}

async function readPayload(response: Response) {
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof payload.message === "string" ? payload.message : "Wallet security is temporarily unavailable.");
  }
  return payload;
}

export default function WalletBiometricsPanel({
  pairingToken,
  pairingMode = false,
}: {
  pairingToken?: string;
  pairingMode?: boolean;
}) {
  const [credentials, setCredentials] = useState<WalletCredential[]>([]);
  const [pairing, setPairing] = useState<PairingCode | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (pairingMode) return;
    let active = true;
    fetch("/api/wallet/biometrics")
      .then(readPayload)
      .then((payload) => {
        if (active) setCredentials(Array.isArray(payload.credentials) ? payload.credentials as WalletCredential[] : []);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load registered devices.");
      });
    return () => {
      active = false;
    };
  }, [pairingMode]);

  async function addBiometric() {
    setBusy("enroll");
    setError("");
    setNotice("");
    try {
      const optionsResponse = await fetch("/api/wallet/biometrics/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairingToken }),
      });
      const { options } = await readPayload(optionsResponse);
      const response = await startRegistration({ optionsJSON: options as PublicKeyCredentialCreationOptionsJSON });
      const verifyResponse = await fetch("/api/wallet/biometrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response, pairingToken }),
      });
      const result = await readPayload(verifyResponse);
      if (Array.isArray(result.credentials)) setCredentials(result.credentials as WalletCredential[]);
      setNotice(typeof result.message === "string" ? result.message : "Biometric unlock is ready on this device.");
    } catch (enrollError) {
      setError(clientWebAuthnError(enrollError, "Unable to add biometric unlock. Try again."));
    } finally {
      setBusy("");
    }
  }

  async function createPairingCode() {
    setBusy("pairing");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/wallet/biometrics/pairing", { method: "POST" });
      const payload = await readPayload(response);
      if (typeof payload.url !== "string" || typeof payload.qrDataUrl !== "string" || typeof payload.expiresAt !== "string") {
        throw new Error("The pairing QR code could not be created. Try again.");
      }
      setPairing({ url: payload.url, qrDataUrl: payload.qrDataUrl, expiresAt: payload.expiresAt });
    } catch (pairingError) {
      setError(pairingError instanceof Error ? pairingError.message : "Unable to create a pairing code.");
    } finally {
      setBusy("");
    }
  }

  async function removeDevice(id: string) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/wallet/biometrics", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentialId: id }),
      });
      const payload = await readPayload(response);
      setCredentials(Array.isArray(payload.credentials) ? payload.credentials as WalletCredential[] : []);
      setNotice(typeof payload.message === "string" ? payload.message : "Biometric device removed.");
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Unable to remove this device.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-[#E91E63]"><FiShield className="size-5" /></div>
          <div>
            <h2 className="font-semibold text-slate-900">Fingerprint and face unlock</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
              Use your device&apos;s fingerprint, face recognition, or screen lock to unlock this wallet. Your biometric data stays on your device.
            </p>
          </div>
        </div>
        {!pairingMode && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addBiometric}
              disabled={Boolean(busy)}
              className="rounded-xl bg-[#E91E63] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#d81b60] disabled:opacity-50"
            >
              {busy === "enroll" ? "Waiting for device…" : "Add this device"}
            </button>
            <button
              type="button"
              onClick={createPairingCode}
              disabled={Boolean(busy)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FiSmartphone /> {busy === "pairing" ? "Creating QR…" : "Pair another device"}
            </button>
          </div>
        )}
      </div>

      {pairingMode && (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
          Continue only if this is your device. You must be signed in to the same CoachPlus account as the device that created the QR code.
        </p>
      )}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700"><FiAlertCircle className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-700"><FiCheckCircle className="mt-0.5 shrink-0" />{notice}</div>}

      {pairingMode ? (
        <button
          type="button"
          onClick={addBiometric}
          disabled={Boolean(busy) || !pairingToken}
          className="rounded-xl bg-[#E91E63] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d81b60] disabled:opacity-50"
        >
          {busy === "enroll" ? "Waiting for device…" : "Enable unlock on this device"}
        </button>
      ) : (
        <>
          {credentials.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">No biometric devices registered yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {credentials.map((credential) => (
                <li key={credential.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{credential.deviceLabel || "This device"}</p>
                    <p className="mt-0.5 text-[9.9px] text-slate-500">
                      Added {new Date(credential.createdAt).toLocaleDateString()}
                      {credential.lastUsedAt ? ` · Last used ${new Date(credential.lastUsedAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDevice(credential.id)}
                    disabled={Boolean(busy)}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:text-rose-700 disabled:opacity-50"
                  >
                    <FiTrash2 /> {busy === credential.id ? "Removing…" : "Remove"}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {pairing && (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
              <Image src={pairing.qrDataUrl} alt="QR code to pair a wallet device" width={340} height={340} unoptimized className="size-64 rounded-lg bg-white p-2" />
              <p className="text-xs font-semibold text-slate-800">Scan this with your other device</p>
              <p className="max-w-md text-[9.9px] leading-relaxed text-slate-500">
                Sign in to the same CoachPlus account on that device, open the scanned link, and confirm its fingerprint or face unlock. This one-time code expires {new Date(pairing.expiresAt).toLocaleTimeString()}.
              </p>
              <a href={pairing.url} className="break-all text-[9.9px] font-medium text-[#E91E63] hover:underline">Open pairing link</a>
              <button type="button" onClick={() => setPairing(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-700">Close QR code</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}