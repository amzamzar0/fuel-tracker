/*
  Business income, profit and a rough figure to set aside for tax.

  The tax estimate is a guide for saving, not a tax calculation: it assumes the profit
  here is the person's only income, and uses 2026-27 rates (checked on litrg.org.uk / gov.uk).
  Your Self Assessment return works out the real amount.
*/
import { taxYearRange } from './csv';
import type { Income } from './types';

export type TaxRegion = 'uk' | 'scotland';

// 2026-27. Bands are of taxable income (after the personal allowance).
const PERSONAL_ALLOWANCE = 12_570_00;
const ALLOWANCE_TAPER_FROM = 100_000_00; // allowance falls by £1 for every £2 above this
const BANDS: Record<TaxRegion, { upTo: number; rate: number }[]> = {
  uk: [
    { upTo: 37_700_00, rate: 0.2 },
    { upTo: 125_140_00, rate: 0.4 },
    { upTo: Infinity, rate: 0.45 },
  ],
  scotland: [
    { upTo: 3_967_00, rate: 0.19 },
    { upTo: 16_956_00, rate: 0.2 },
    { upTo: 31_092_00, rate: 0.21 },
    { upTo: 62_430_00, rate: 0.42 },
    { upTo: 125_140_00, rate: 0.45 },
    { upTo: Infinity, rate: 0.48 },
  ],
};
// Class 4 National Insurance for the self-employed (UK-wide).
const NI_LOWER = 12_570_00;
const NI_UPPER = 50_270_00;
const NI_MAIN = 0.06;
const NI_ABOVE = 0.02;

export const TAX_RATES_YEAR = '2026-27';

export interface TaxEstimate {
  incomeTaxPence: number;
  nationalInsurancePence: number;
  totalPence: number;
}

/** Rough income tax and Class 4 NI on a year's profit, assuming no other income. */
export function estimateTax(profitPence: number, region: TaxRegion = 'uk'): TaxEstimate {
  const profit = Math.max(0, profitPence);
  const allowance = Math.max(0, PERSONAL_ALLOWANCE - Math.max(0, Math.floor((profit - ALLOWANCE_TAPER_FROM) / 2)));
  let taxable = Math.max(0, profit - allowance);
  let tax = 0;
  let lower = 0;
  for (const band of BANDS[region]) {
    const inBand = Math.min(taxable, band.upTo - lower);
    if (inBand <= 0) break;
    tax += inBand * band.rate;
    taxable -= inBand;
    lower = band.upTo;
  }
  const ni = Math.max(0, Math.min(profit, NI_UPPER) - NI_LOWER) * NI_MAIN + Math.max(0, profit - NI_UPPER) * NI_ABOVE;
  const incomeTaxPence = Math.round(tax);
  const nationalInsurancePence = Math.round(ni);
  return { incomeTaxPence, nationalInsurancePence, totalPence: incomeTaxPence + nationalInsurancePence };
}

export interface IncomeSummary {
  incomePence: number;
  count: number;
  /** Income minus business costs. */
  profitPence: number;
  tax: TaxEstimate;
}

/** One person's income in a tax year, set against their business costs. */
export function incomeSummary(input: {
  incomes: Income[];
  profileId: string;
  taxYear: string;
  businessCostsPence: number;
  region?: TaxRegion;
}): IncomeSummary {
  const { from, to } = taxYearRange(input.taxYear);
  const rows = input.incomes.filter((i) => !i.deletedAt && i.profileId === input.profileId && i.date >= from && i.date <= to);
  const incomePence = rows.reduce((a, i) => a + i.amountPence, 0);
  const profitPence = incomePence - input.businessCostsPence;
  return { incomePence, count: rows.length, profitPence, tax: estimateTax(profitPence, input.region) };
}
