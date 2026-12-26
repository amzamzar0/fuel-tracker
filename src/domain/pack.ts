/*
  The accountant pack: one zip with the Excel workbook, every receipt photo named by date,
  and a short read-me. This file decides names and contents; data/financeExport.ts builds the zip.
*/

/** What goes into Excel exports and the accountant pack. Chosen in the export sheet and remembered. */
export interface ExportOptions {
  fuel: boolean; // fill-ups logged on the Fuel tab
  costs: boolean; // receipts and other costs
  income: boolean;
  trips: boolean; // business mileage log
  monthSheets: boolean;
  photos: boolean; // accountant pack only
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = { fuel: true, costs: true, income: true, trips: true, monthSheets: true, photos: true };

export function cleanExportOptions(raw: unknown): ExportOptions {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_EXPORT_OPTIONS };
  for (const k of Object.keys(out) as (keyof ExportOptions)[]) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  return out;
}

/** Characters Windows, Mac and iPhone all accept in file names. */
export function safeFileName(s: string, max = 60): string {
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() || 'receipt';
}

export interface PhotoItem {
  recordId: string;
  date: string; // YYYY-MM-DD
  label: string; // shop or description
  pence: number;
}

/**
 * File names for receipt photos, e.g. "2026-04-06 Halfords £84.99.jpg".
 * Sorting by name puts them in date order. Clashes get " (2)", " (3)"...
 */
export function photoFileNames(items: PhotoItem[]): Map<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  for (const it of sorted) {
    const base = safeFileName(`${it.date} ${it.label} £${(it.pence / 100).toFixed(2)}`, 80);
    let name = `${base}.jpg`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).jpg`;
    used.add(name.toLowerCase());
    names.set(it.recordId, name);
  }
  return names;
}

export function packReadme(info: { person?: string; period: string; createdOn: string; photos: number; workbook: string }): string {
  return [
    `Records${info.person ? ` for ${info.person}` : ''}: ${info.period}`,
    `Made with Fuel Tracker on ${info.createdOn}.`,
    '',
    `${info.workbook}: summary, every payment by date, and the other sheets you chose.`,
    info.photos ? `receipts/: ${info.photos} receipt photo${info.photos === 1 ? '' : 's'}, named by date, place and amount. The "Receipt photo" column in the workbook gives each file name.` : 'No receipt photos are included.',
    '',
    '"Business" amounts are the business-use share of each payment, as set in the app.',
    'This is a record-keeping aid, not tax advice.',
    '',
  ].join('\r\n');
}
