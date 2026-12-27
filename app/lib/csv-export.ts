/** Pure CSV helpers shared by report and audit-log exports (Excel-compatible). */

export const UTF8_BOM = "\uFEFF";

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = value instanceof Date ? value.toISOString() : String(value);
  // Guard against spreadsheet formula injection in exported user-supplied text.
  const safe = /^[=+\-@\t\r]/.test(text) && typeof value === "string" ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function rowsToCsv(columns: readonly string[], rows: readonly Record<string, unknown>[]): string {
  const header = columns.map(escapeCsvCell).join(",");
  const lines = rows.map((row) => columns.map((column) => escapeCsvCell(row[column])).join(","));
  return `${UTF8_BOM}${[header, ...lines].join("\r\n")}\r\n`;
}

/** Builds a CSV filename like coachplus-revenue-2026-12-28.csv. */
export function csvFilename(prefix: string, now = new Date()): string {
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
  return `coachplus-${safePrefix}-${now.toISOString().slice(0, 10)}.csv`;
}
