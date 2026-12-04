/**
 * Tiny RFC 4180 CSV builder with spreadsheet-formula injection protection.
 */
function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = value instanceof Date ? value.toISOString() : String(value);
  // Prevent CSV/formula injection when the file is opened in Excel/Sheets
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) str = `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns: { key: keyof T; header: string }[],
): string {
  const header = columns.map((c) => escapeCell(c.header)).join(',');
  const lines = rows.map((row) => columns.map((c) => escapeCell(row[c.key])).join(','));
  // UTF-8 BOM so Excel renders Bengali text correctly
  return '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n';
}
