/**
 * CSV for Excel: UTF-8 with a byte order mark (without it Excel reads Arabic as mojibake), CRLF line ends,
 * every cell quoted. A cell that starts like a formula gets a leading apostrophe, so a respondent cannot
 * plant «=HYPERLINK(...)» in the admin's spreadsheet.
 */

export const BOM = '﻿';

export function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return BOM + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** 07701234567 → «0770 123 4567». With the spaces Excel keeps it as text and does not drop the leading zero. */
export const spacedPhone = (p: string | null) => (p && /^\d{11}$/.test(p) ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : (p ?? ''));
