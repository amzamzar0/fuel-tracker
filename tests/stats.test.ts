import { describe, expect, it } from 'vitest';
import { calculateTanks } from '../src/domain/mpg';
import {
  bestAndWorst,
  economyByCondition,
  economyByFuelType,
  fuelTypesUsed,
  mixedFuelTankCount,
  monthlySpend,
  mpgSeries,
  stationPrices,
} from '../src/domain/stats';
import { filterEntries, isFiltered, NO_FILTER } from '../src/domain/filters';
import type { FuelEntry } from '../src/domain/types';

let n = 0;
function fill(p: Partial<FuelEntry> & { litres: number; isFull: boolean; dateTime: string }): FuelEntry {
  n += 1;
  return {
    id: `s${n}`,
    createdAt: '',
    updatedAt: '',
    vehicleId: 'car',
    fuelType: 'E10',
    pricePerLitrePence: 140,
    totalPence: Math.round(p.litres * (p.pricePerLitrePence ?? 140)),
    onReserve: false,
    missedPrevious: false,
    ...p,
  };
}

// Three tanks: motorway E10 (50 mpg), town E5 (30 mpg), a missed-fill tank (no MPG).
const G = 4.54609;
const entries = [
  fill({ dateTime: '2026-01-05T10:00', litres: 40, isFull: true, odometerMiles: 0, stationId: 'shell' }),
  fill({ dateTime: '2026-01-20T10:00', litres: 10 * G, isFull: true, odometerMiles: 500, drivingCondition: 'motorway', stationId: 'tesco', pricePerLitrePence: 130 }),
  fill({ dateTime: '2026-03-02T10:00', litres: 5 * G, isFull: true, odometerMiles: 650, drivingCondition: 'town', fuelType: 'E5', stationId: 'shell', pricePerLitrePence: 150 }),
  fill({ dateTime: '2026-03-10T10:00', litres: 2, isFull: false, odometerMiles: 700, stationId: 'tesco', pricePerLitrePence: 136 }),
  fill({ dateTime: '2026-03-20T10:00', litres: 30, isFull: true, odometerMiles: 1100, missedPrevious: true, stationId: 'shell' }),
];
const tanks = calculateTanks(entries);

describe('statistics', () => {
  it('plots MPG only for confirmed tanks', () => {
    const series = mpgSeries(tanks);
    expect(series.map((p) => Math.round(p.value))).toEqual([50, 30]);
  });

  it('totals spend by month and shows empty months as zero', () => {
    const months = monthlySpend(entries);
    expect(months.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(months[1]).toMatchObject({ pence: 0, fillUps: 0 });
    expect(months[0].fillUps).toBe(2);
  });

  it('weights MPG by condition and leaves out tanks with none', () => {
    const byCondition = economyByCondition(tanks);
    expect(byCondition.map((g) => g.key)).toEqual(['motorway', 'town']);
    expect(byCondition[0].mpg).toBeCloseTo(50, 8);
    expect(byCondition[1].mpg).toBeCloseTo(30, 8);
  });

  it('compares fuel types using whole tanks only', () => {
    const byType = economyByFuelType(tanks);
    expect(byType.map((g) => g.key)).toEqual(['E10', 'E5']);
    expect(mixedFuelTankCount(tanks)).toBe(0);
  });

  it('ranks stations by litre-weighted price, per fuel type', () => {
    const prices = stationPrices(entries, 'E10');
    expect(prices.map((p) => p.stationId)).toEqual(['tesco', 'shell']);
    const tesco = prices[0];
    expect(tesco.visits).toBe(2);
    // 45.46 L at 130p and 2 L at 136p: closer to 130 than a plain average (133) would be
    expect(tesco.averagePence).toBeCloseTo((10 * G * 130 + 2 * 136) / (10 * G + 2), 8);
    expect(tesco.lowestPence).toBe(130);
    expect(stationPrices(entries, 'E5').map((p) => p.stationId)).toEqual(['shell']);
  });

  it('lists fuel types by how often they were used', () => {
    expect(fuelTypesUsed(entries)).toEqual(['E10', 'E5']);
  });

  it('finds best and worst tanks, ignoring short ones', () => {
    const { best, worst } = bestAndWorst(tanks);
    expect(Math.round(best!.mpg!)).toBe(50);
    expect(Math.round(worst!.mpg!)).toBe(30);
    const short = calculateTanks([
      fill({ dateTime: '2026-05-01T10:00', litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ dateTime: '2026-05-02T10:00', litres: 1, isFull: true, odometerMiles: 40 }),
    ]);
    expect(bestAndWorst(short)).toEqual({ best: null, worst: null });
  });

  it('returns empty results with no data', () => {
    expect(monthlySpend([])).toEqual([]);
    expect(mpgSeries([])).toEqual([]);
    expect(bestAndWorst([])).toEqual({ best: null, worst: null });
  });
});

describe('history filters', () => {
  it('shows everything with no filter', () => {
    expect(filterEntries(entries, NO_FILTER)).toHaveLength(5);
    expect(isFiltered(NO_FILTER)).toBe(false);
  });
  it('filters by inclusive date range', () => {
    expect(filterEntries(entries, { fill: 'all', from: '2026-01-20', to: '2026-03-02' })).toHaveLength(2);
  });
  it('filters by station, fuel type and fill', () => {
    expect(filterEntries(entries, { fill: 'all', stationId: 'shell' })).toHaveLength(3);
    expect(filterEntries(entries, { fill: 'all', fuelType: 'E5' })).toHaveLength(1);
    expect(filterEntries(entries, { fill: 'partial' })).toHaveLength(1);
    expect(filterEntries(entries, { fill: 'full', stationId: 'tesco' })).toHaveLength(1);
    expect(isFiltered({ fill: 'partial' })).toBe(true);
  });
});
