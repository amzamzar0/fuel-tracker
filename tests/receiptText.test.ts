import { describe, expect, it } from 'vitest';
import { cleanGuess, findDate, findTotal, parseReceiptText } from '../src/domain/receiptText';

const TODAY = '2026-12-25';

// Text as phone OCR really returns it: capitals, stray symbols, spacing errors.
const SHELL = `SHELL HIGH STREET
123 High Street, Leeds LS1 4AB
VAT No. 235 7632 55
Pump 4  UNLEADED
40.12 L @ 142.9 p/L
TOTAL            £57.33
VAT @ 20%         £9.56
VISA CONTACTLESS  £57.33
12/12/2026 14:32`;

const HALFORDS = `HALFORDS
Store 0421 Retail Park
BRAKE PADS FRONT     34.99
WIPER BLADE          12.00
SUBTOTAL             46.99
DISCOUNT             -2.00
TOTAL TO PAY         44.99
CHANGE                0.00
03 Nov 2026`;

const PARKING = `NCP Car Park
Leeds Station
Tariff: 2 hrs
Entry 08:15 Exit 10:02
Amount
6.50
Date: 05.10.26`;

const GARAGE = `JOHNSON & SONS MOTORS LTD
Unit 4, Mill Lane
INVOICE 2231
Labour 1.5hrs         90.00
Parts                 45.50
Sub total            135.50
VAT                   27.10
Balance due          162.60
Date 2026-09-14`;

const TESCO_FOOD = `TESCO
Express
Sandwich 3.50
Coffee 2.80
TOTAL 6.30
Clubcard points 6
25/12/26`;

describe('reading receipt text', () => {
  it('reads a fuel receipt', () => {
    expect(parseReceiptText(SHELL, TODAY)).toEqual({
      merchant: 'Shell', date: '2026-12-12', totalPence: 5733, category: 'fuel', description: '40.12 L unleaded',
    });
  });

  it('reads a parts receipt and ignores subtotal, discount and change', () => {
    expect(parseReceiptText(HALFORDS, TODAY)).toMatchObject({ merchant: 'Halfords', date: '2026-11-03', totalPence: 4499, category: 'parts' });
  });

  it('reads parking with the amount on the next line', () => {
    expect(parseReceiptText(PARKING, TODAY)).toMatchObject({ merchant: 'NCP', date: '2026-10-05', totalPence: 650, category: 'parking' });
  });

  it('uses the first line as the name of an unknown garage', () => {
    expect(parseReceiptText(GARAGE, TODAY)).toMatchObject({
      merchant: 'Johnson & Sons Motors Ltd', date: '2026-09-14', totalPence: 16260, category: 'repair',
    });
  });

  it("doesn't call a supermarket receipt fuel unless it says so", () => {
    const g = parseReceiptText(TESCO_FOOD, TODAY);
    expect(g).toMatchObject({ merchant: 'Tesco', totalPence: 630, category: 'other', date: '2026-12-25' });
    expect(parseReceiptText(`TESCO PETROL\nDIESEL 30.00 L\nTOTAL 41.10`, TODAY)).toMatchObject({ category: 'fuel', totalPence: 4110, description: '30 L diesel' });
  });

  it('leaves out what it cannot find', () => {
    expect(parseReceiptText('', TODAY)).toEqual({});
    expect(parseReceiptText('~~ ## 1', TODAY)).toEqual({});
  });
});

describe('dates', () => {
  it('reads UK day-first dates in many forms', () => {
    expect(findDate('01/02/2026', TODAY)).toBe('2026-02-01');
    expect(findDate('1-2-26', TODAY)).toBe('2026-02-01');
    expect(findDate('3rd March 2026', TODAY)).toBe('2026-03-03');
    expect(findDate('Sept 9, 2026', TODAY)).toBe('2026-09-09');
  });
  it('ignores impossible, future and very old dates', () => {
    expect(findDate('31/02/2026', TODAY)).toBeUndefined();
    expect(findDate('01/06/2027', TODAY)).toBeUndefined();
    expect(findDate('01/06/2012', TODAY)).toBeUndefined();
    expect(findDate('Ref 99/99/2026 then 04/04/2026', TODAY)).toBe('2026-04-04');
  });
});

describe('totals', () => {
  it('does not mistake times, dates or litre prices for money', () => {
    expect(findTotal('12:30\n05.10.26\n142.9p\nTOTAL 20.00')).toBe(2000);
  });
  it('copes with thousands, commas and OCR spaces', () => {
    expect(findTotal('TOTAL £1,234.56')).toBe(123456);
    expect(findTotal('TOTAL 12, 50')).toBe(1250);
    expect(findTotal('TOTAL 45. 00')).toBe(4500);
  });
  it('falls back to the largest amount when nothing says total', () => {
    expect(findTotal('item 3.00\nitem 4.50\n7.50')).toBe(750);
  });
});

describe('checking an AI answer', () => {
  it('keeps good values and drops bad or made-up ones', () => {
    expect(cleanGuess({ merchant: ' BP ', date: '2026-12-01', total: 61.2, category: 'fuel', description: '' }, TODAY)).toEqual({
      merchant: 'BP', date: '2026-12-01', totalPence: 6120, category: 'fuel',
    });
    expect(cleanGuess({ merchant: '', date: '2031-01-01', total: -5, category: 'snacks' }, TODAY)).toEqual({});
    expect(cleanGuess('nonsense', TODAY)).toEqual({});
    expect(cleanGuess({ total: '£1,020.00' }, TODAY)).toEqual({ totalPence: 102000 });
  });
});
