/*
  Unit conversions and formatting. Everything here is a small pure function, easy to test.
  Rule: calculate with full precision, round only when showing a number on screen.
*/

/** One UK (imperial) gallon in litres. A US gallon is 3.785 L, so never use that. */
export const LITRES_PER_UK_GALLON = 4.54609;

export function litresToUkGallons(litres: number): number {
  return litres / LITRES_PER_UK_GALLON;
}

/** UK MPG = miles / (litres / 4.54609). Returns null if it can't be worked out. */
export function ukMpg(miles: number, litres: number): number | null {
  if (!(miles > 0) || !(litres > 0)) return null;
  return miles / litresToUkGallons(litres);
}

/** Total price in whole pence from litres and pence per litre, rounded like a pump receipt. */
export function totalPenceFrom(litres: number, pricePerLitrePence: number): number {
  return Math.round(litres * pricePerLitrePence);
}

/** Price per litre in pence (1 decimal) from a total and litres, for when only the total is known. */
export function pricePerLitreFrom(totalPence: number, litres: number): number {
  return Math.round((totalPence / litres) * 10) / 10;
}

/**
 * Reads a number typed by a person. Accepts "36.16", " 1,234 ", "£54.59" and "142.9p".
 * Returns null for empty or invalid input instead of guessing.
 */
export function parseNumber(input: string): number | null {
  const cleaned = input.replace(/[£p,\s]/gi, '');
  if (cleaned === '' || !/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** "54.59" (pounds, as typed) to 5459 pence. */
export function poundsToPence(input: string): number | null {
  const n = parseNumber(input);
  return n === null ? null : Math.round(n * 100);
}

export function formatPounds(pence: number): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);
}

/** 5459 to "54.59", for putting a value back into a text field. */
export function penceToPoundsInput(pence: number): string {
  return (pence / 100).toFixed(2);
}

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

export function formatMpg(mpg: number): string {
  return formatNumber(mpg, 1);
}

export function formatDate(dateTime: string): string {
  const d = new Date(dateTime);
  return Number.isNaN(d.getTime()) ? dateTime : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(dateTime: string): string {
  const d = new Date(dateTime);
  return Number.isNaN(d.getTime())
    ? dateTime
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
