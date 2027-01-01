"use client";

import { useMemo, useState } from "react";
import { FiCheckCircle, FiRotateCcw, FiSave, FiAlertCircle } from "react-icons/fi";

type Template = {
  stage: string;
  label: string;
  subject: string;
  body: string;
  isCustom: boolean;
};

const SUBJECT_MAX = 180;
const BODY_MAX = 12000;

const PLACEHOLDER_HELP: Record<string, string> = {
  fullName: "Applicant's full name",
  subjects: "Subjects they applied to teach",
  assessmentDate: "Assessment date",
  assessmentTime: "Assessment time",
  assessmentMode: "In-person or online",
  assessmentLocation: "Location or meeting link",
  assessmentContactPhone: "Contact phone for the assessment",
  missingDocument: "Document they need to upload",
  missingDocumentReason: "Why the document is needed",
  reuploadLink: "Secure upload link",
  appUrl: "Website address",
};

export default function ApplicationEmailTemplates({
  initialTemplates,
  placeholders,
}: {
  initialTemplates: Template[];
  placeholders: string[];
}) {
  const [templates, setTemplates] = useState<Template[]>(initialTemplates);
  const [selectedStage, setSelectedStage] = useState(initialTemplates[0]?.stage ?? "");
  const selected = templates.find((t) => t.stage === selectedStage);
  const [subject, setSubject] = useState(selected?.subject ?? "");
  const [body, setBody] = useState(selected?.body ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const dirty = useMemo(
    () => !!selected && (subject !== selected.subject || body !== selected.body),
    [selected, subject, body],
  );

  function selectStage(stage: string) {
    const next = templates.find((t) => t.stage === stage);
    setSelectedStage(stage);
    setSubject(next?.subject ?? "");
    setBody(next?.body ?? "");
    setMessage(null);
  }

  function insertPlaceholder(name: string) {
    setBody((current) => `${current}{{${name}}}`);
  }

  async function send(payload: Record<string, unknown>) {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/teacher-application-email-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: selectedStage, ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: data.message || "Could not save the email." });
        return;
      }
      const updated: Template[] = data.templates ?? templates;
      setTemplates(updated);
      const next = updated.find((t) => t.stage === selectedStage);
      setSubject(next?.subject ?? "");
      setBody(next?.body ?? "");
      setMessage({
        ok: true,
        text: payload.reset
          ? "Default email restored."
          : "Saved. Applicants will receive this version from now on.",
      });
    } catch {
      setMessage({ ok: false, text: "Could not save the email. Check your connection." });
    } finally {
      setSaving(false);
    }
  }

  function save() {
    if (!subject.trim() || subject.length > SUBJECT_MAX || !body.trim() || body.length > BODY_MAX) {
      setMessage({ ok: false, text: `Add a subject (up to ${SUBJECT_MAX} characters) and a message (up to ${BODY_MAX.toLocaleString("en-US")} characters).` });
      return;
    }
    void send({ subject, body });
  }

  function restoreDefault() {
    if (!confirm("Restore the default wording for this email? Your saved changes will be removed.")) return;
    void send({ reset: true });
  }

  return (
    <section className="rounded-3xl bg-white p-8 shadow-sm border border-slate-200">
      <div className="mb-6">
        <h2 className="text-base sm:text-lg font-semibold text-slate-900">Application Status Emails</h2>
        <p className="mt-1 text-[11.7px] text-slate-500">
          Edit the emails teacher applicants receive at each stage. Your saved version is what they will see.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="flex flex-row gap-2 overflow-x-auto lg:flex-col">
          {templates.map((t) => (
            <button
              key={t.stage}
              type="button"
              onClick={() => selectStage(t.stage)}
              className={`shrink-0 rounded-xl border px-4 py-3 text-left text-[11.7px] font-semibold transition ${
                t.stage === selectedStage
                  ? "border-[#0f172a] bg-[#0f172a] text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
              }`}
            >
              <span className="block">{t.label}</span>
              <span className={`mt-0.5 block text-[9.5px] font-medium ${t.stage === selectedStage ? "text-white/70" : "text-slate-400"}`}>
                {t.isCustom ? "Custom wording" : "Default wording"}
              </span>
            </button>
          ))}
        </div>

        {selected && (
          <div className="space-y-4">
            <label className="block text-xs font-semibold text-slate-600">
              Subject
              <input
                value={subject}
                maxLength={SUBJECT_MAX}
                onChange={(event) => setSubject(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Message
              <textarea
                value={body}
                maxLength={BODY_MAX}
                rows={14}
                onChange={(event) => setBody(event.target.value)}
                className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              />
              <span className="mt-1 block text-right font-normal text-slate-400">{body.length}/{BODY_MAX.toLocaleString("en-US")}</span>
            </label>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Insert details</p>
              <div className="flex flex-wrap gap-1.5">
                {placeholders.map((name) => (
                  <button
                    key={name}
                    type="button"
                    title={PLACEHOLDER_HELP[name] ?? name}
                    onClick={() => insertPlaceholder(name)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:border-slate-400"
                  >
                    {`{{${name}}}`}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[10px] text-slate-500">
                Details are filled in from the applicant&apos;s application. On the approval email, <strong>{"{{INVITE_LINK}}"}</strong> is replaced with their account setup link.
              </p>
            </div>

            {message && (
              <p className={`flex items-center gap-1.5 text-[10.5px] font-semibold ${message.ok ? "text-emerald-600" : "text-rose-600"}`}>
                {message.ok ? <FiCheckCircle /> : <FiAlertCircle />} {message.text}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={restoreDefault}
                disabled={saving || !selected.isCustom}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FiRotateCcw className="size-4" /> Restore default
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || !dirty}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f172a] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E91E63] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FiSave className="size-4" /> {saving ? "Saving..." : "Save email"}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
