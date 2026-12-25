import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import type { ExpenseRow } from '../src/domain/csv';
import { columnLetter, expensesWorkbook, monthLabel } from '../src/domain/workbook';
import { excelDate, safeSheetName, writeXlsx } from '../src/export/xlsx';

const row = (date: string, pence: number, category = 'Parts', businessPercent = 100, extra: Partial<ExpenseRow> = {}): ExpenseRow => ({
  date, taxYear: '2026-27', person: 'Dad', vehicle: 'Ford Transit', category, description: 'Item', paidTo: 'Shop',
  pence, businessPercent, businessPence: Math.round((pence * businessPercent) / 100), photo: 'No', notes: '', ...extra,
});

// Dad's year: two months, a 60% van and a 100% parking ticket.
const rows = [
  row('2026-04-06', 8499, 'Parts', 60),
  row('2026-04-20', 650, 'Parking'),
  row('2026-05-02', 6000, 'Fuel', 60),
];

describe('Excel layout', () => {
  const book = expensesWorkbook(rows, { person: 'Dad', period: 'Tax year 2026 to 27', createdOn: '25/12/2026' });

  it('has a summary, all expenses, then one sheet per month in date order', () => {
    expect(book.sheets.map((s) => s.name)).toEqual(['Summary', 'All expenses', 'Apr 2026', 'May 2026']);
  });

  it('totals every payment, with a formula over the right cells', () => {
    const all = book.sheets[1];
    const total = all.rows[all.rows.length - 1];
    expect(total[6]).toMatchObject({ value: 151.49, formula: 'SUM(G2:G4)' });
    expect(total[8]).toMatchObject({ value: 93.49, formula: 'SUM(I2:I4)' }); // 50.99 + 6.50 + 36.00
    const april = book.sheets[2];
    expect(april.rows.length).toBe(1 + 2 + 2); // header, 2 payments, gap, total
    expect(april.rows[april.rows.length - 1][6]).toMatchObject({ value: 91.49, formula: 'SUM(G2:G3)' });
  });

  it('summarises by month and category', () => {
    const text = book.sheets[0].rows.map((r) => r.map((c) => c.value).join('|'));
    expect(text).toContain('April 2026|2|91.49|57.49');
    expect(text).toContain('May 2026|1|60|36');
    expect(text.filter((l) => l.startsWith('Total|3|151.49|93.49')).length).toBe(2); // both tables agree
  });

  it('keeps dates in order across the new year', () => {
    const b = expensesWorkbook([row('2026-12-30', 100), row('2027-01-02', 100)], { period: 'x', createdOn: 'y' });
    expect(b.sheets.map((s) => s.name).slice(2)).toEqual(['Dec 2026', 'Jan 2027']);
  });

  it('still makes a valid workbook with nothing in it', () => {
    const b = expensesWorkbook([], { period: 'x', createdOn: 'y' });
    expect(b.sheets.map((s) => s.name)).toEqual(['Summary', 'All expenses']);
    expect(() => writeXlsx(b)).not.toThrow();
  });
});

describe('xlsx file', () => {
  it('converts dates and column letters like Excel', () => {
    expect(excelDate('2026-04-06')).toBe(46118);
    expect(excelDate('1900-03-01')).toBe(61);
    expect([0, 25, 26, 51, 52].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA']);
    expect(monthLabel('2026-04')).toBe('Apr 2026');
    expect(safeSheetName('A/B: [test]?')).toBe('A B   test');
  });

  it('writes a zip with every part Excel needs, safely escaped', () => {
    const tricky = [row('2026-04-06', 1234, 'Parts', 100, { description: 'Bolts & nuts <M8> "zinc"', notes: '=HYPERLINK("x")\u0007' })];
    const bytes = writeXlsx(expensesWorkbook(tricky, { person: 'Dad', period: 'p', createdOn: 'c' }));
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml',
      'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml',
    ]);
    const sheet2 = strFromU8(files['xl/worksheets/sheet2.xml']);
    expect(sheet2).toContain('Bolts &amp; nuts &lt;M8&gt; &quot;zinc&quot;');
    expect(sheet2).toContain('<v>46118</v>'); // a real date, not text
    expect(sheet2).not.toContain('\u0007');
    // Text is stored as text, so a note starting with "=" can never run as a formula.
    expect(sheet2).toContain('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK');
    expect(sheet2).toContain('<f>SUM(G2:G2)</f>');
  });
});
