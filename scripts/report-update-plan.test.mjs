import assert from "node:assert/strict";
import test from "node:test";
import {
  diffReportUpdate,
  parseReportUpdateInput,
  reportUpdateNotifiesStudent,
} from "../app/lib/report-update-plan.ts";

test("accepts valid status, reply and internal note updates", () => {
  const parsed = parseReportUpdateInput({
    status: "resolved",
    adminReply: "  We spoke to the tutor.  ",
    internalNote: "  Follow up next week  ",
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    status: "resolved",
    adminReply: "We spoke to the tutor.",
    internalNote: "Follow up next week",
  });
});

test("rejects invalid statuses and empty updates", () => {
  assert.equal(parseReportUpdateInput({ status: "closed" }).ok, false);
  assert.equal(parseReportUpdateInput({}).ok, false);
  assert.equal(parseReportUpdateInput(null).ok, false);
  assert.equal(parseReportUpdateInput({ adminReply: 123 }).ok, false);
});

test("unchanged values create no history entries", () => {
  const diff = diffReportUpdate(
    { status: "reviewed", adminReply: "Hello" },
    { status: "reviewed", adminReply: "Hello", internalNote: "   " },
  );
  assert.equal(diff.hasChanges, false);
  assert.equal(diff.statusChange, null);
  assert.equal(diff.replyChange, null);
  assert.equal(diff.internalNote, null);
});

test("status changes and replies notify the student; internal notes do not", () => {
  const existing = { status: "new", adminReply: null };

  const statusOnly = diffReportUpdate(existing, { status: "reviewed" });
  assert.deepEqual(statusOnly.statusChange, { from: "new", to: "reviewed" });
  assert.equal(reportUpdateNotifiesStudent(statusOnly), true);

  const replyOnly = diffReportUpdate(existing, { adminReply: "Thanks for reporting." });
  assert.deepEqual(replyOnly.replyChange, { from: null, to: "Thanks for reporting." });
  assert.equal(reportUpdateNotifiesStudent(replyOnly), true);

  const noteOnly = diffReportUpdate(existing, { internalNote: "Check the attendance log." });
  assert.equal(noteOnly.internalNote, "Check the attendance log.");
  assert.equal(reportUpdateNotifiesStudent(noteOnly), false);
});
