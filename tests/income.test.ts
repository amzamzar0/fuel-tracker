import { describe, expect, it } from 'vitest';
import { estimateTax, incomeSummary } from '../src/domain/income';
import type { Income } from '../src/domain/types';

const inc = (date: string, pounds: number, profileId = 'dad'): Income => ({
  id: `${date}-${pounds}`, createdAt: '', updatedAt: '', profileId, date, amountPence: pounds * 100, source: 'Customer',
});

describe('rough tax to set aside (2026-27)', () => {
  it('is nothing under the personal allowance', () => {
    expect(estimateTax(12_570_00).totalPence).toBe(0);
    expect(estimateTax(-500_00).totalPence).toBe(0);
  });
  it('works out basic rate tax and Class 4 NI', () => {
    // £30,000 profit: (30,000 - 12,570) = 17,430 taxed at 20% = 3,486; NI 6% = 1,045.80
    expect(estimateTax(30_000_00)).toEqual({ incomeTaxPence: 3_486_00, nationalInsurancePence: 1_045_80, totalPence: 4_531_80 });
  });
  it('moves into the higher rate and the lower NI rate', () => {
    // £60,000: tax 37,700*20% + 9,730*40% = 7,540 + 3,892 = 11,432; NI 37,700*6% + 9,730*2% = 2,262 + 194.60
    expect(estimateTax(60_000_00)).toEqual({ incomeTaxPence: 11_432_00, nationalInsurancePence: 2_456_60, totalPence: 13_888_60 });
  });
  it('removes the personal allowance above £100,000', () => {
    // £125,140: allowance gone, so 37,700*20% + 87,440*40% = 7,540 + 34,976 = 42,516
    expect(estimateTax(125_140_00).incomeTaxPence).toBe(42_516_00);
  });
  it('uses Scottish bands when asked', () => {
    // £30,000: 3,967*19% + 12,989*20% + 474*21% = 753.73 + 2,597.80 + 99.54 = 3,451.07
    expect(estimateTax(30_000_00, 'scotland').incomeTaxPence).toBe(3_451_07);
  });
});

describe('income in a tax year', () => {
  const incomes = [inc('2026-04-05', 999), inc('2026-04-06', 1000), inc('2027-04-05', 2000), inc('2026-06-01', 500, 'me'), { ...inc('2026-07-01', 700), deletedAt: 'x' }];
  it('counts only that person, that year, and not deleted entries', () => {
    const s = incomeSummary({ incomes, profileId: 'dad', taxYear: '2026-27', businessCostsPence: 1200_00 });
    expect(s).toMatchObject({ incomePence: 3000_00, count: 2, profitPence: 1800_00 });
    expect(s.tax.totalPence).toBe(0);
  });
  it('can show a loss', () => {
    expect(incomeSummary({ incomes, profileId: 'me', taxYear: '2026-27', businessCostsPence: 800_00 }).profitPence).toBe(-300_00);
  });
});
