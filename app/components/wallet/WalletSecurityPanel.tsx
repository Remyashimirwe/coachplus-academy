"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiAlertCircle, FiArrowRight, FiCheckCircle, FiClock, FiKey, FiLock, FiShield, FiUnlock } from "react-icons/fi";
import { walletSecurityEventLabels } from "@/app/lib/wallet-security-policy";
import WalletBiometricsPanel from "@/app/components/wallet/WalletBiometricsPanel";

export type WalletSecuritySection = "overview" | "biometrics" | "passcode" | "password";

export type WalletSecurityEventView = {
  id: string;
  action: string;
  detail: string | null;
  createdAt: string;
};

export type WalletSecurityStateView = {
  hasPassword: boolean;
  configured: boolean;
  unlocked: boolean;
  unlockExpiresAt: string | null;
  lockedOutUntil: string | null;
  failedAttempts: number;
  events: WalletSecurityEventView[];
};

function stateFromPayload(payload: Record<string, unknown>): WalletSecurityStateView {
  return {
    hasPassword: Boolean(payload.hasPassword),
    configured: Boolean(payload.configured),
    unlocked: Boolean(payload.unlocked),
    unlockExpiresAt: typeof payload.unlockExpiresAt === "string" ? payload.unlockExpiresAt : null,
    lockedOutUntil: typeof payload.lockedOutUntil === "string" ? payload.lockedOutUntil : null,
    failedAttempts: typeof payload.failedAttempts === "number" ? payload.failedAttempts : 0,
    events: Array.isArray(payload.events) ? payload.events as WalletSecurityEventView[] : [],
  };
}

function minutesLeft(iso: string | null) {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));
}

export default function WalletSecurityPanel({
  basePath,
  initialState,
  setupMode = false,
  section = "overview",
}: {
  basePath: string;
  initialState: WalletSecurityStateView;
  setupMode?: boolean;
  section?: WalletSecuritySection;
}) {
  const router = useRouter();
  const [state, setState] = useState(initialState);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const [password, setPassword] = useState("");
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [resetMode, setResetMode] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordEditorOpen, setPasswordEditorOpen] = useState(section === "password" || !initialState.hasPassword);

  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  async function savePasscode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPasscode !== confirmPasscode) {
      setError("The two passcodes do not match.");
      return;
    }
    setBusy("passcode");
    try {
      const response = await fetch("/api/wallet/security/passcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password,
          currentPasscode: state.configured && !resetMode ? currentPasscode : undefined,
          newPasscode,
          resetWithPassword: state.configured ? resetMode : false,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to save your wallet passcode.");
      setState(stateFromPayload(payload));
      setPassword("");
      setCurrentPasscode("");
      setNewPasscode("");
      setConfirmPasscode("");
      setResetMode(false);
      setNotice(payload.message || "Wallet passcode saved. Unlock your wallet to continue.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to save your wallet passcode.");
    } finally {
      setBusy("");
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy("password");
    try {
      const response = await fetch("/api/wallet/security/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: state.hasPassword ? currentPassword : undefined,
          newPassword,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to update your password.");
      setState(stateFromPayload(payload));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordEditorOpen(false);
      setNotice(payload.message || "Password updated. Unlock your wallet again.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update your password.");
    } finally {
      setBusy("");
    }
  }

  async function lockNow() {
    setBusy("lock");
    try {
      await fetch("/api/wallet/lock", { method: "POST" });
      router.push(`${basePath}/unlock`);
      router.refresh();
    } finally {
      setBusy("");
    }
  }

  const remaining = minutesLeft(state.unlockExpiresAt);
  const lockedOut = Boolean(state.lockedOutUntil && new Date(state.lockedOutUntil).getTime() > now);
  const unlockExpired = !state.unlockExpiresAt || new Date(state.unlockExpiresAt).getTime() <= now;
  const effectivelyUnlocked = state.unlocked && !unlockExpired;
  const sectionTitles: Record<WalletSecuritySection, string> = {
    overview: "Wallet security",
    biometrics: "Fingerprint and face unlock",
    passcode: state.configured ? "Change wallet passcode" : "Create wallet passcode",
    password: state.hasPassword ? "Change account password" : "Set account password",
  };
  const sectionDescriptions: Record<WalletSecuritySection, string> = {
    overview: "Passcode, password, lockout, and activity for your wallet.",
    biometrics: "Manage the devices that can unlock your wallet with fingerprint or face recognition.",
    passcode: "Your six-digit passcode is required every time your wallet locks.",
    password: "Your account password is the recovery factor for a forgotten passcode.",
  };

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E91E63]">Wallet protection</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">{sectionTitles[section]}</h1>
          <p className="mt-1 text-xs text-slate-500">{sectionDescriptions[section]}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {section !== "overview" && (
            <Link href={`${basePath}/security`} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Back to security
            </Link>
          )}
          <Link href={basePath} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Back to wallet
          </Link>
          {effectivelyUnlocked && (
            <button
              type="button"
              onClick={lockNow}
              disabled={busy === "lock"}
              className="flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <FiLock /> Lock now
            </button>
          )}
        </div>
      </header>

      {setupMode && !state.configured && section !== "password" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Your wallet is not protected yet. Create a passcode and make sure your password is set before using deposits or payouts.
        </div>
      )}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><FiAlertCircle className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><FiCheckCircle className="mt-0.5 shrink-0" />{notice}</div>}

      {section === "overview" && <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className={`mb-3 flex size-10 items-center justify-center rounded-xl ${state.configured ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
            <FiShield className="size-5" />
          </div>
          <p className="text-xs font-medium text-slate-500">Passcode</p>
          <p className="mt-1 text-xs font-semibold text-slate-900">{state.configured ? "Created" : "Not set yet"}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className={`mb-3 flex size-10 items-center justify-center rounded-xl ${effectivelyUnlocked ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>
            {effectivelyUnlocked ? <FiUnlock className="size-5" /> : <FiLock className="size-5" />}
          </div>
          <p className="text-xs font-medium text-slate-500">Wallet access</p>
          <p className="mt-1 text-xs font-semibold text-slate-900">
            {effectivelyUnlocked ? `Unlocked · ${remaining} min left` : lockedOut ? "Temporarily locked" : "Locked"}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <FiClock className="size-5" />
          </div>
          <p className="text-xs font-medium text-slate-500">Auto-lock</p>
          <p className="mt-1 text-xs font-semibold text-slate-900">After 10 minutes idle</p>
        </div>
      </section>}

      {section === "overview" && (
        <section className="grid gap-3 md:grid-cols-3" aria-label="Wallet security settings">
          <Link href={`${basePath}/security/biometrics`} className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-pink-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E91E63] focus-visible:ring-offset-2">
            <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-pink-50 text-[#E91E63]"><FiShield className="size-4" /></div>
            <h2 className="text-sm font-semibold leading-5 text-slate-900">Fingerprint and face unlock</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Manage biometric devices for your wallet.</p>
            <span className="mt-auto flex w-full items-center justify-between rounded-xl bg-pink-50 px-3 py-2.5 text-xs font-semibold text-[#C2185B] transition group-hover:bg-[#E91E63] group-hover:text-white group-focus-visible:bg-[#E91E63] group-focus-visible:text-white">
              <span>Manage devices</span><FiArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
          <Link href={`${basePath}/security/passcode`} className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-pink-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E91E63] focus-visible:ring-offset-2">
            <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-pink-50 text-[#E91E63]"><FiKey className="size-4" /></div>
            <h2 className="text-sm font-semibold leading-5 text-slate-900">{state.configured ? "Change wallet passcode" : "Create wallet passcode"}</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Create or update your six-digit wallet passcode.</p>
            <span className="mt-auto flex w-full items-center justify-between rounded-xl bg-pink-50 px-3 py-2.5 text-xs font-semibold text-[#C2185B] transition group-hover:bg-[#E91E63] group-hover:text-white group-focus-visible:bg-[#E91E63] group-focus-visible:text-white">
              <span>{state.configured ? "Change passcode" : "Create passcode"}</span><FiArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
          <Link href={`${basePath}/security/password`} className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-pink-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E91E63] focus-visible:ring-offset-2">
            <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><FiLock className="size-4" /></div>
            <h2 className="text-sm font-semibold leading-5 text-slate-900">{state.hasPassword ? "Change account password" : "Set account password"}</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Keep your passcode recovery option up to date.</p>
            <span className="mt-auto flex w-full items-center justify-between rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-semibold text-slate-700 transition group-hover:bg-slate-900 group-hover:text-white group-focus-visible:bg-slate-900 group-focus-visible:text-white">
              <span>{state.hasPassword ? "Change password" : "Set password"}</span><FiArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        </section>
      )}

      {section === "biometrics" && state.configured && <WalletBiometricsPanel />}
      {section === "biometrics" && !state.configured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Create a wallet passcode before registering biometric unlock. <Link href={`${basePath}/security/passcode`} className="font-semibold underline">Set up passcode</Link>
        </div>
      )}

      {section === "passcode" && lockedOut && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Too many incorrect passcodes. Try again after {new Date(state.lockedOutUntil!).toLocaleTimeString()}.
        </div>
      )}

      {(section === "passcode" || section === "password") && <div className="grid items-start gap-5 xl:grid-cols-2">
        {section === "passcode" && (
        <form onSubmit={savePasscode} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-pink-50 text-[#E91E63]"><FiKey className="size-5" /></div>
            <div>
              <h2 className="font-semibold text-slate-900">{state.configured ? "Change wallet passcode" : "Create wallet passcode"}</h2>
              <p className="text-xs text-slate-500">6 digits. Required every time your wallet locks.</p>
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Account password
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]"
            />
          </label>

          {state.configured && !resetMode && (
            <label className="block text-xs font-medium text-slate-700">
              Current passcode
              <input
                required
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={currentPasscode}
                onChange={(event) => setCurrentPasscode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm tracking-[0.3em] outline-none focus:border-[#E91E63]"
              />
            </label>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              New passcode
              <input
                required
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={newPasscode}
                onChange={(event) => setNewPasscode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm tracking-[0.3em] outline-none focus:border-[#E91E63]"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Confirm passcode
              <input
                required
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={confirmPasscode}
                onChange={(event) => setConfirmPasscode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm tracking-[0.3em] outline-none focus:border-[#E91E63]"
              />
            </label>
          </div>

          {state.configured && (
            <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-slate-50 p-3 text-[9.9px] text-slate-600">
              <input type="checkbox" checked={resetMode} onChange={(event) => setResetMode(event.target.checked)} className="mt-0.5 accent-[#E91E63]" />
              <span>I forgot my current passcode — reset it using my account password. This signs out active wallet unlocks.</span>
            </label>
          )}

          <button type="submit" disabled={busy === "passcode"} className="w-full rounded-xl bg-[#E91E63] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d81b60] disabled:opacity-50">
            {busy === "passcode" ? "Saving…" : state.configured ? "Save new passcode" : "Create passcode"}
          </button>
          <p className="text-[9.9px] leading-relaxed text-slate-500">The passcode is stored only as a salted hash. We cannot show it back to you.</p>
        </form>
        )}

        {section === "password" && (
        <form onSubmit={savePassword} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><FiLock className="size-5" /></div>
            <div>
              <h2 className="font-semibold text-slate-900">{state.hasPassword ? "Change account password" : "Set account password"}</h2>
              <p className="text-xs text-slate-500">The password is the recovery factor for a forgotten passcode.</p>
            </div>
          </div>

          {state.hasPassword && !passwordEditorOpen ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">Your account password is set. Change it here; your wallet will lock until you unlock again.</p>
              <button
                type="button"
                onClick={() => setPasswordEditorOpen(true)}
                className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Change password
              </button>
            </div>
          ) : (
            <>
              {state.hasPassword && (
                <label className="block text-xs font-medium text-slate-700">
                  Current password
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]"
                  />
                </label>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-700">
                  New password
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Confirm password
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy === "password"} className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
                  {busy === "password" ? "Saving…" : state.hasPassword ? "Update password" : "Set password"}
                </button>
                {state.hasPassword && (
                  <button type="button" onClick={() => setPasswordEditorOpen(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    Cancel
                  </button>
                )}
              </div>
              <p className="text-[9.9px] leading-relaxed text-slate-500">Use at least 8 characters with a letter and a number. Changing it locks the wallet until you unlock again.</p>
            </>
          )}
        </form>
        )}
      </div>}

      {section === "overview" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4">
          <h2 className="font-semibold text-slate-900">Security activity</h2>
          <p className="text-xs text-slate-500">Recent unlocks and credential changes. IP addresses are stored only as hashes.</p>
        </div>
        {state.events.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No wallet security activity yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {state.events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">{walletSecurityEventLabels[event.action] || event.action}</p>
                  {event.detail && <p className="mt-0.5 text-[9.9px] text-slate-500">{event.detail}</p>}
                </div>
                <time className="text-[9px] text-slate-400">{new Date(event.createdAt).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  );
}
