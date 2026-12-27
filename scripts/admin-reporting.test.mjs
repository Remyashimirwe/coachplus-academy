import assert from "node:assert/strict";
import test from "node:test";
import { csvFilename, escapeCsvCell, rowsToCsv, UTF8_BOM } from "../app/lib/csv-export.ts";

test("escapes commas, quotes and newlines in CSV cells", () => {
  assert.equal(escapeCsvCell("plain"), "plain");
  assert.equal(escapeCsvCell('a,b'), '"a,b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvCell(null), "");
  assert.equal(escapeCsvCell(new Date("2026-12-28T00:00:00Z")), "2026-12-28T00:00:00.000Z");
});

test("prevents spreadsheet formula injection", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+1"), "'+1");
  assert.equal(escapeCsvCell("@cmd"), "'@cmd");
  // Numbers are never prefixed.
  assert.equal(escapeCsvCell(-5), "-5");
});

test("builds an Excel-compatible CSV with BOM and CRLF rows", () => {
  const csv = rowsToCsv(["month", "amount"], [
    { month: "2026-12", amount: 12000 },
    { month: "2026-11", amount: "=1,234" },
  ]);
  assert.equal(
    csv,
    `${UTF8_BOM}month,amount\r\n2026-12,12000\r\n2026-11,"'=1,234"\r\n`,
  );
});

test("sanitizes export filenames", () => {
  assert.equal(csvFilename("Revenue Report", new Date("2026-12-28T10:00:00Z")), "coachplus-revenue-report-2026-12-28.csv");
});
