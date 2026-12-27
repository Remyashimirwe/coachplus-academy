/** Pure validation and change detection for admin report updates. No database access. */

export const REPORT_STATUSES = ["new", "reviewed", "resolved"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_REPLY_MAX_LENGTH = 4000;
export const REPORT_INTERNAL_NOTE_MAX_LENGTH = 4000;

export interface ReportUpdatePatch {
  status?: ReportStatus;
  adminReply?: string;
  internalNote?: string;
}

export interface ReportUpdateDiff {
  statusChange: { from: string; to: ReportStatus } | null;
  replyChange: { from: string | null; to: string } | null;
  internalNote: string | null;
  hasChanges: boolean;
}

type ValidationResult =
  | { ok: true; value: ReportUpdatePatch }
  | { ok: false; error: string };

/**
 * Validates the JSON body accepted by PATCH /api/admin/reports/:id.
 * At least one of status, adminReply or internalNote must be present.
 */
export function parseReportUpdateInput(body: unknown): ValidationResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body." };
  }
  const raw = body as Record<string, unknown>;
  const value: ReportUpdatePatch = {};

  if (raw.status !== undefined) {
    if (typeof raw.status !== "string" || !(REPORT_STATUSES as readonly string[]).includes(raw.status)) {
      return { ok: false, error: "Invalid report status." };
    }
    value.status = raw.status as ReportStatus;
  }

  if (raw.adminReply !== undefined) {
    if (typeof raw.adminReply !== "string") {
      return { ok: false, error: "Admin reply must be text." };
    }
    const reply = raw.adminReply.trim();
    if (reply.length > REPORT_REPLY_MAX_LENGTH) {
      return { ok: false, error: `Admin reply must be ${REPORT_REPLY_MAX_LENGTH} characters or fewer.` };
    }
    value.adminReply = reply;
  }

  if (raw.internalNote !== undefined) {
    if (typeof raw.internalNote !== "string") {
      return { ok: false, error: "Internal note must be text." };
    }
    const note = raw.internalNote.trim();
    if (note.length > REPORT_INTERNAL_NOTE_MAX_LENGTH) {
      return { ok: false, error: `Internal note must be ${REPORT_INTERNAL_NOTE_MAX_LENGTH} characters or fewer.` };
    }
    value.internalNote = note;
  }

  if (value.status === undefined && value.adminReply === undefined && value.internalNote === undefined) {
    return { ok: false, error: "Nothing to update." };
  }
  return { ok: true, value };
}

/**
 * Describes what actually changed. Unchanged values produce no history entry
 * and no student notification; an empty reply/note is ignored.
 */
export function diffReportUpdate(
  existing: { status: string; adminReply: string | null },
  patch: ReportUpdatePatch,
): ReportUpdateDiff {
  const statusChange =
    patch.status !== undefined && patch.status !== existing.status
      ? { from: existing.status, to: patch.status }
      : null;

  const reply = patch.adminReply?.trim() ?? "";
  const replyChange =
    reply.length > 0 && reply !== (existing.adminReply ?? "")
      ? { from: existing.adminReply, to: reply }
      : null;

  const note = patch.internalNote?.trim() ?? "";
  const internalNote = note.length > 0 ? note : null;

  return {
    statusChange,
    replyChange,
    internalNote,
    hasChanges: Boolean(statusChange || replyChange || internalNote),
  };
}

/** Whether the student should be notified/emailed for this update. */
export function reportUpdateNotifiesStudent(diff: ReportUpdateDiff) {
  return Boolean(diff.statusChange || diff.replyChange);
}
