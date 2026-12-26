/*
  Guesses a receipt's details from its text (the text comes from reading the photo,
  either on the phone or by AI). Pure functions only, so every rule here is tested.

  It's a guess: the receipt form shows what was filled in so you can check and correct it.
  Rules are tuned for UK receipts: £ amounts, day-first dates, UK shops and car parks.
*/
import type { CostCategory } from './types';

export interface ReceiptGuess {
  merchant?: string;
  date?: string; // YYYY-MM-DD
  totalPence?: number;
  category?: CostCategory;
  description?: string;
}

// Known UK names, written as they should appear. Matching ignores case, spaces and punctuation.
const MERCHANTS: { name: string; match: RegExp; category: CostCategory }[] = [
  { name: 'Shell', match: /\bshell\b/, category: 'fuel' },
  { name: 'BP', match: /\bbp\b|\bbp express\b/, category: 'fuel' },
  { name: 'Esso', match: /\besso\b/, category: 'fuel' },
  { name: 'Texaco', match: /\btexaco\b/, category: 'fuel' },
  { name: 'Gulf', match: /\bgulf\b/, category: 'fuel' },
  { name: 'Jet', match: /\bjet\b/, category: 'fuel' },
  { name: 'Murco', match: /\bmurco\b/, category: 'fuel' },
  { name: 'Applegreen', match: /\bapplegreen\b/, category: 'fuel' },
  { name: 'Moto', match: /\bmoto\b/, category: 'fuel' },
  { name: 'Halfords', match: /\bhalfords\b/, category: 'parts' },
  { name: 'Euro Car Parts', match: /\beuro ?car ?parts\b/, category: 'parts' },
  { name: 'GSF Car Parts', match: /\bgsf\b/, category: 'parts' },
  { name: 'Screwfix', match: /\bscrewfix\b/, category: 'parts' },
  { name: 'Toolstation', match: /\btoolstation\b/, category: 'parts' },
  { name: 'Kwik Fit', match: /\bkwik ?fit\b/, category: 'repair' },
  { name: 'ATS Euromaster', match: /\bats euromaster\b|\beuromaster\b/, category: 'tyres' },
  { name: 'National Tyres', match: /\bnational tyres?\b/, category: 'tyres' },
  { name: 'Formula One Autocentres', match: /\bformula one autocentres?\b/, category: 'service' },
  { name: 'NCP', match: /\bncp\b|national car parks/, category: 'parking' },
  { name: 'RingGo', match: /\bring ?go\b/, category: 'parking' },
  { name: 'PayByPhone', match: /\bpay ?by ?phone\b/, category: 'parking' },
  { name: 'JustPark', match: /\bjust ?park\b/, category: 'parking' },
  { name: 'APCOA', match: /\bapcoa\b/, category: 'parking' },
  { name: 'Q-Park', match: /\bq ?park\b/, category: 'parking' },
  { name: 'Euro Car Parks', match: /\beuro ?car ?parks\b/, category: 'parking' },
  { name: 'Dart Charge', match: /\bdart ?charge\b/, category: 'tolls' },
  { name: 'M6toll', match: /\bm6 ?toll\b/, category: 'tolls' },
  { name: 'TfL', match: /\btfl\b|transport for london/, category: 'tolls' },
  { name: 'DVLA', match: /\bdvla\b/, category: 'tax' },
  // Supermarkets: category comes from the words on the receipt (fuel or not).
  { name: 'Tesco', match: /\btesco\b/, category: 'other' },
  { name: "Sainsbury's", match: /\bsainsbury'?s?\b/, category: 'other' },
  { name: 'Asda', match: /\basda\b/, category: 'other' },
  { name: 'Morrisons', match: /\bmorrisons\b/, category: 'other' },
  { name: 'Costco', match: /\bcostco\b/, category: 'other' },
];

// Words that say what was bought, checked in this order. Fuel words win over the shop's usual category.
const KEYWORDS: { category: CostCategory; match: RegExp }[] = [
  { category: 'fuel', match: /\b(unleaded|diesel|petrol|super ?unl|v-?power|ultimate|momentum|synergy|e10|e5|pump ?\d|ltrs?|litres?)\b/ },
  { category: 'parking', match: /\b(car ?park|parking|pay ?(and|&) ?display|tariff|stay)\b/ },
  { category: 'tolls', match: /\b(toll|congestion|ulez|crossing charge|clean air zone)\b/ },
  { category: 'mot', match: /\bm\.?o\.?t\.?\b/ },
  { category: 'tyres', match: /\btyres?\b/ },
  { category: 'brakes', match: /\bbrake|pads?\b|\bdiscs?\b/ },
  { category: 'oil', match: /\b(engine oil|oil change|\d+w-?\d+)\b/ },
  { category: 'service', match: /\b(full service|interim service|service)\b/ },
  { category: 'insurance', match: /\binsurance\b/ },
  { category: 'tax', match: /\b(vehicle tax|road tax|ved)\b/ },
  { category: 'repair', match: /\b(labour|repair|diagnostic)\b/ },
];

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number, today: string): string | undefined {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return undefined; // e.g. 31 Feb
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const t = new Date(`${today}T00:00:00Z`).getTime();
  // Receipts aren't from the future (1 day of slack for time zones) or more than 7 years old.
  if (dt.getTime() > t + 86400000 || dt.getTime() < t - 7 * 366 * 86400000) return undefined;
  return iso;
}

/** First believable date on the receipt, read day-first as in the UK. */
export function findDate(text: string, today: string): string | undefined {
  const t = text.toLowerCase();
  const patterns: { re: RegExp; get: (m: RegExpMatchArray) => [number, number, number] }[] = [
    { re: /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, get: (m) => [+m[1], +m[2], +m[3]] },
    { re: /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, get: (m) => [+m[3], +m[2], +m[1]] },
    { re: /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})[\s,-]+(\d{4}|\d{2})\b/g, get: (m) => [+m[3], MONTHS[m[2].slice(0, 4)] ?? MONTHS[m[2].slice(0, 3)] ?? 0, +m[1]] },
    { re: /\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g, get: (m) => [+m[3], MONTHS[m[1].slice(0, 4)] ?? MONTHS[m[1].slice(0, 3)] ?? 0, +m[2]] },
  ];
  const found: { index: number; iso: string }[] = [];
  for (const p of patterns) {
    for (const m of t.matchAll(p.re)) {
      const [y, mo, d] = p.get(m);
      const iso = validDate(y, mo, d, today);
      if (iso) found.push({ index: m.index ?? 0, iso });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found[0]?.iso;
}

// Amounts like 12.34, £12.34, 1,234.56, 12,34 (some tills), allowing a space OCR adds after the point.
const AMOUNT = /£?\s?(\d{1,3}(?:,\d{3})*|\d+)\s?[.,]\s?(\d{2})(?!\d)/g;

function amountsIn(line: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(AMOUNT)) {
    // Skip parts of dates and times (12.05.26, 12:30) and litre prices like 142.9.
    const before = line.slice(Math.max(0, (m.index ?? 0) - 1), m.index);
    const after = line.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 1);
    if (/[.:/-]/.test(after) || /[/:]/.test(before)) continue;
    out.push(Number(m[1].replace(/,/g, '')) * 100 + Number(m[2]));
  }
  return out;
}

const NOT_TOTAL = /sub ?-?total|\bvat\b|\btax\b|change|saving|discount|points|tendered|cash ?back|net\b|excl|you saved|balance remaining|clubcard|nectar/;
const TOTAL_WORDS: RegExp[] = [
  /total (to pay|due|paid)|amount (due|paid|to pay)|balance (due|to pay)|grand total|to pay/,
  /\btotal\b|\btotal:/,
  /\b(card|visa|mastercard|debit|credit|contactless|amex|apple ?pay|google ?pay|sale)\b/,
  /\bamount\b/,
];

/** The amount paid: the "total" line if there is one, otherwise the largest amount. */
export function findTotal(text: string): number | undefined {
  const lines = text.toLowerCase().split(/\r?\n/);
  for (const words of TOTAL_WORDS) {
    const hits: number[] = [];
    lines.forEach((line, i) => {
      if (!words.test(line) || NOT_TOTAL.test(line)) return;
      let amounts = amountsIn(line);
      // Some tills put the amount on the next line.
      if (!amounts.length && lines[i + 1] && !NOT_TOTAL.test(lines[i + 1])) amounts = amountsIn(lines[i + 1]);
      if (amounts.length) hits.push(amounts[amounts.length - 1]);
    });
    const best = Math.max(0, ...hits.filter((p) => p > 0 && p < 1_000_000));
    if (best) return best;
  }
  const all = lines.filter((l) => !NOT_TOTAL.test(l)).flatMap(amountsIn).filter((p) => p > 0 && p < 1_000_000);
  return all.length ? Math.max(...all) : undefined;
}

const squash = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9'&]+/g, ' ').trim()} `;

/** A known shop, or failing that the first line that looks like a name. */
export function findMerchant(text: string): { name?: string; category?: CostCategory } {
  const flat = squash(text);
  for (const m of MERCHANTS) if (m.match.test(flat)) return { name: m.name, category: m.category };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 6);
  for (const line of lines) {
    const letters = line.replace(/[^A-Za-z]/g, '');
    if (letters.length < 3 || letters.length / line.length < 0.6) continue; // mostly numbers or symbols
    if (/\b(tel|vat|www|receipt|invoice|welcome|thank|tax invoice|copy|reg no)\b/i.test(line)) continue;
    if (/\b(road|rd|street|st|lane|ln|avenue|ave|way|close|drive|park|[A-Z]{1,2}\d{1,2}[A-Z]?\s?\d[A-Z]{2})\b/.test(line) && !/ltd|limited/i.test(line)) continue;
    const name = line.replace(/\s{2,}/g, ' ').replace(/[^\w&'.\- ]/g, '').trim();
    const titled = name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name;
    return { name: titled.slice(0, 40) };
  }
  return {};
}

/** Litres bought, for fuel receipts ("40.12 L", "40.12 LTR", "Litres 40.12"). */
export function findLitres(text: string): number | undefined {
  const t = text.toLowerCase();
  const m = t.match(/(\d{1,3}[.,]\d{1,3})\s?(?:l\b|ltrs?\b|litres?\b)/) ?? t.match(/(?:litres?|ltrs?|volume)[:\s]+(\d{1,3}[.,]\d{1,3})/);
  if (!m) return undefined;
  const n = Number(m[1].replace(',', '.'));
  return n > 1 && n < 200 ? n : undefined;
}

export function findCategory(text: string, merchantCategory?: CostCategory): CostCategory | undefined {
  const flat = squash(text);
  if (KEYWORDS[0].match.test(flat)) return 'fuel';
  if (merchantCategory && merchantCategory !== 'other') return merchantCategory;
  for (const k of KEYWORDS.slice(1)) if (k.match.test(flat)) return k.category;
  return merchantCategory;
}

/** Everything we can guess from a receipt's text. Fields we can't find are left out. */
export function parseReceiptText(text: string, today: string): ReceiptGuess {
  const merchant = findMerchant(text);
  const category = findCategory(text, merchant.category);
  const litres = category === 'fuel' ? findLitres(text) : undefined;
  const fuelType = /diesel/i.test(text) ? 'diesel' : /unleaded|petrol|e10|e5/i.test(text) ? 'unleaded' : '';
  const guess: ReceiptGuess = {
    merchant: merchant.name,
    date: findDate(text, today),
    totalPence: findTotal(text),
    category,
    description: litres ? `${litres} L ${fuelType}`.trim() : undefined,
  };
  return Object.fromEntries(Object.entries(guess).filter(([, v]) => v !== undefined && v !== '')) as ReceiptGuess;
}

const CATEGORY_KEYS: CostCategory[] = ['mot', 'insurance', 'tax', 'service', 'oil', 'tyres', 'brakes', 'repair', 'parts', 'fuel', 'tolls', 'parking', 'other'];

/** Checks an AI's answer the same way, so a wrong or made-up value is dropped rather than saved. */
export function cleanGuess(raw: unknown, today: string): ReceiptGuess {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const out: ReceiptGuess = {};
  const merchant = str(o.merchant).slice(0, 60);
  if (merchant) out.merchant = merchant;
  const d = str(o.date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = d ? validDate(+d[1], +d[2], +d[3], today) : undefined;
  if (date) out.date = date;
  const total = typeof o.total === 'number' ? o.total : Number(str(o.total).replace(/[£,]/g, ''));
  if (Number.isFinite(total) && total > 0 && total < 10000) out.totalPence = Math.round(total * 100);
  if (CATEGORY_KEYS.includes(o.category as CostCategory)) out.category = o.category as CostCategory;
  const description = str(o.description).slice(0, 80);
  if (description) out.description = description;
  return out;
}
