/*
  Lays out an Excel workbook of expenses, organised by date:
    1. Summary      - totals by month and by category
    2. All expenses - every payment, oldest first, with a total row
    3. One sheet per month (e.g. "Apr 2026"), each with its own total

  This file only decides WHAT goes in each cell. Turning it into a real .xlsx file
  is done by export/xlsx.ts, so the layout can be tested without any file handling.
*/
import type { ExpenseRow } from './csv';

export type CellStyle = 'text' | 'bold' | 'title' | 'muted' | 'date' | 'money' | 'percent' | 'int' | 'boldMoney' | 'boldInt' | 'header' | 'headerRight';

export interface Cell {
  value: string | number | null;
  style?: CellStyle;
  /** Excel formula without the "=", e.g. SUM(H2:H9). value holds its result so the file reads correctly before Excel recalculates. */
  formula?: string;
}

export interface WorkSheet {
  name: string;
  widths: number[]; // in characters
  rows: Cell[][];
  /** Rows to keep visible at the top while scrolling. */
  freezeRows?: number;
}

export interface Workbook {
  sheets: WorkSheet[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-04" -> "Apr 2026" */
export function monthLabel(ym: string, full = false): string {
  const [y, m] = ym.split('-').map(Number);
  return `${(full ? FULL_MONTHS : MONTHS)[m - 1]} ${y}`;
}

/** Column letter for a 0-based index: 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const t = (value: string | null, style: CellStyle = 'text'): Cell => ({ value, style });
const money = (pence: number, style: CellStyle = 'money'): Cell => ({ value: Math.round(pence) / 100, style });

const EXPENSE_HEADERS = ['Date', 'Category', 'Description', 'Paid to', 'Vehicle', 'Person', 'Amount', 'Business use', 'Business amount', 'Receipt photo', 'Notes'];
const EXPENSE_WIDTHS = [12, 20, 28, 20, 18, 12, 12, 13, 16, 13, 30];
const AMOUNT_COL = 6; // G
const BUSINESS_COL = 8; // I

function expenseSheet(name: string, rows: ExpenseRow[]): WorkSheet {
  const header = EXPENSE_HEADERS.map((h, i) => t(h, i >= AMOUNT_COL && i <= BUSINESS_COL ? 'headerRight' : 'header'));
  const body = rows.map((r) => [
    { value: r.date, style: 'date' as const },
    t(r.category),
    t(r.description),
    t(r.paidTo),
    t(r.vehicle),
    t(r.person),
    money(r.pence),
    { value: r.businessPercent, style: 'percent' as const },
    money(r.businessPence),
    t(r.photo),
    t(r.notes),
  ]);
  const last = rows.length + 1; // header is row 1
  const sum = (col: number, pence: number): Cell => ({
    value: Math.round(pence) / 100,
    style: 'boldMoney',
    formula: rows.length ? `SUM(${columnLetter(col)}2:${columnLetter(col)}${last})` : undefined,
  });
  const total: Cell[] = EXPENSE_HEADERS.map(() => t(null));
  total[0] = t('Total', 'bold');
  total[1] = t(`${rows.length} item${rows.length === 1 ? '' : 's'}`, 'muted');
  total[AMOUNT_COL] = sum(AMOUNT_COL, rows.reduce((a, r) => a + r.pence, 0));
  total[BUSINESS_COL] = sum(BUSINESS_COL, rows.reduce((a, r) => a + r.businessPence, 0));
  return { name, widths: EXPENSE_WIDTHS, rows: [header, ...body, [], total], freezeRows: 1 };
}

interface Group { key: string; label: string; count: number; pence: number; businessPence: number }

function groupBy(rows: ExpenseRow[], keyOf: (r: ExpenseRow) => string, labelOf: (key: string) => string): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const key = keyOf(r);
    const g = map.get(key) ?? { key, label: labelOf(key), count: 0, pence: 0, businessPence: 0 };
    g.count += 1;
    g.pence += r.pence;
    g.businessPence += r.businessPence;
    map.set(key, g);
  }
  return [...map.values()];
}

function groupTable(title: string, firstHeading: string, groups: Group[]): Cell[][] {
  const totals = groups.reduce((a, g) => ({ c: a.c + g.count, p: a.p + g.pence, b: a.b + g.businessPence }), { c: 0, p: 0, b: 0 });
  return [
    [t(title, 'bold')],
    [t(firstHeading, 'header'), t('Items', 'headerRight'), t('Paid', 'headerRight'), t('Business', 'headerRight')],
    ...groups.map((g) => [t(g.label), { value: g.count, style: 'int' as const }, money(g.pence), money(g.businessPence)]),
    [t('Total', 'bold'), { value: totals.c, style: 'boldInt' as const }, money(totals.p, 'boldMoney'), money(totals.b, 'boldMoney')],
  ];
}

/** Builds the whole workbook. rows must already be filtered (person, tax year) and sorted by date. */
export function expensesWorkbook(rows: ExpenseRow[], info: { person?: string; period: string; createdOn: string }): Workbook {
  const months = groupBy(rows, (r) => r.date.slice(0, 7), (k) => monthLabel(k, true));
  const categories = groupBy(rows, (r) => r.category, (k) => k).sort((a, b) => b.pence - a.pence);
  const summary: WorkSheet = {
    name: 'Summary',
    widths: [24, 10, 14, 14],
    rows: [
      [t(`Expenses${info.person ? ` - ${info.person}` : ''}`, 'title')],
      [t(`${info.period}. Made with Fuel Tracker on ${info.createdOn}.`, 'muted')],
      [t('Business = the business-use share of each payment. A record-keeping aid, not tax advice.', 'muted')],
      [],
      ...groupTable('By month', 'Month', months),
      [],
      ...groupTable('By category', 'Category', categories),
    ],
  };
  const used = new Set(['Summary', 'All expenses']);
  const monthSheets = months.map((m) => {
    let name = monthLabel(m.key);
    while (used.has(name)) name += ' ';
    used.add(name);
    return expenseSheet(name, rows.filter((r) => r.date.startsWith(m.key)));
  });
  return { sheets: [summary, expenseSheet('All expenses', rows), ...monthSheets] };
}
