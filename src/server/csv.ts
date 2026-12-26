/**
 * One CSV cell, quoted. Values that a spreadsheet could read as a formula are prefixed with an
 * apostrophe so they display as plain text.
 */
export function csvCell(value: unknown): string {
  let text = value instanceof Date ? value.toISOString() : value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
