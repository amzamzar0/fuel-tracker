/*
  Figures for the Statistics screen. Pure functions: tanks and entries in, numbers out.
  Rules: only real recorded data is used, MPG averages are weighted by distance,
  and anything that can't be worked out is left out rather than guessed.
*/
import type { DrivingCondition, FuelEntry } from './types';
import { sortEntries, type Tank } from './mpg';
import { ukMpg } from './units';

/** Tanks shorter than this are left out of best/worst: a 20-mile tank is too noisy to compare. */
export const MIN_MILES_FOR_RANKING = 50;

export interface Point {
  dateTime: string;
  value: number;
}

function confirmed(tanks: Tank[]): Tank[] {
  return tanks.filter((t) => t.status === 'confirmed' && t.miles != null && t.mpg != null);
}

/** One point per confirmed tank, dated by the full fill that closed it. */
export function mpgSeries(tanks: Tank[]): Point[] {
  return confirmed(tanks).map((t) => ({ dateTime: t.endDateTime!, value: t.mpg! }));
}

/** Fuel cost per mile in pence, one point per confirmed tank. */
export function costPerMileSeries(tanks: Tank[]): Point[] {
  return confirmed(tanks).map((t) => ({ dateTime: t.endDateTime!, value: t.costPerMilePence! }));
}

/** Price per litre of each purchase, split by fuel type. */
export function priceSeries(entries: FuelEntry[]): Record<string, Point[]> {
  const out: Record<string, Point[]> = {};
  for (const e of sortEntries(entries)) (out[e.fuelType] ??= []).push({ dateTime: e.dateTime, value: e.pricePerLitrePence });
  return out;
}

export interface MonthTotal {
  month: string; // 'YYYY-MM'
  pence: number;
  litres: number;
  fillUps: number;
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * Spend per calendar month, every purchase included.
 * Months between your first and last purchase with no fill-ups show as £0 (nothing was bought),
 * so the time axis stays even.
 */
export function monthlySpend(entries: FuelEntry[]): MonthTotal[] {
  const list = sortEntries(entries);
  if (!list.length) return [];
  const byMonth = new Map<string, MonthTotal>();
  for (const e of list) {
    const month = e.dateTime.slice(0, 7);
    const t = byMonth.get(month) ?? { month, pence: 0, litres: 0, fillUps: 0 };
    t.pence += e.totalPence;
    t.litres += e.litres;
    t.fillUps += 1;
    byMonth.set(month, t);
  }
  const out: MonthTotal[] = [];
  const last = list[list.length - 1].dateTime.slice(0, 7);
  for (let m = list[0].dateTime.slice(0, 7); m <= last; m = nextMonth(m)) {
    out.push(byMonth.get(m) ?? { month: m, pence: 0, litres: 0, fillUps: 0 });
  }
  return out;
}

export interface GroupEconomy {
  key: string;
  mpg: number;
  costPerMilePence: number;
  miles: number;
  tanks: number;
}

/** Weighted MPG and cost per mile for groups of confirmed tanks. */
function economyBy(tanks: Tank[], keyOf: (t: Tank) => string | null): GroupEconomy[] {
  const groups = new Map<string, Tank[]>();
  for (const t of confirmed(tanks)) {
    const key = keyOf(t);
    if (key) groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups].map(([key, ts]) => {
    const miles = ts.reduce((a, t) => a + t.miles!, 0);
    const litres = ts.reduce((a, t) => a + t.litres, 0);
    const cost = ts.reduce((a, t) => a + t.costPence, 0);
    return { key, mpg: ukMpg(miles, litres)!, costPerMilePence: cost / miles, miles, tanks: ts.length };
  });
}

const CONDITION_ORDER: DrivingCondition[] = ['motorway', 'a-road', 'town', 'mixed'];

/** MPG by driving condition. Tanks with no condition recorded are left out. */
export function economyByCondition(tanks: Tank[]): GroupEconomy[] {
  return economyBy(tanks, (t) => t.condition).sort(
    (a, b) => CONDITION_ORDER.indexOf(a.key as DrivingCondition) - CONDITION_ORDER.indexOf(b.key as DrivingCondition),
  );
}

/** MPG by fuel type. Tanks that mixed fuel types are left out, so the comparison is fair. */
export function economyByFuelType(tanks: Tank[]): GroupEconomy[] {
  return economyBy(tanks, (t) => (t.fuelType === 'mixed' ? null : t.fuelType)).sort((a, b) => a.key.localeCompare(b.key));
}

/** Tanks of mixed fuel, reported so the person knows why some tanks aren't in the comparison. */
export function mixedFuelTankCount(tanks: Tank[]): number {
  return confirmed(tanks).filter((t) => t.fuelType === 'mixed').length;
}

export interface StationPrice {
  stationId: string;
  fuelType: string;
  /** Litre-weighted: total paid / total litres, so a 2 L top-up doesn't count as much as a full tank. */
  averagePence: number;
  lowestPence: number;
  highestPence: number;
  visits: number;
  lastVisit: string;
}

/** Average price per litre at each station, for one fuel type, cheapest first. */
export function stationPrices(entries: FuelEntry[], fuelType: string): StationPrice[] {
  const groups = new Map<string, FuelEntry[]>();
  for (const e of sortEntries(entries)) {
    if (!e.stationId || e.fuelType !== fuelType) continue;
    groups.set(e.stationId, [...(groups.get(e.stationId) ?? []), e]);
  }
  return [...groups]
    .map(([stationId, es]) => {
      const litres = es.reduce((a, e) => a + e.litres, 0);
      const paid = es.reduce((a, e) => a + e.litres * e.pricePerLitrePence, 0);
      const prices = es.map((e) => e.pricePerLitrePence);
      return {
        stationId,
        fuelType,
        averagePence: paid / litres,
        lowestPence: Math.min(...prices),
        highestPence: Math.max(...prices),
        visits: es.length,
        lastVisit: es[es.length - 1].dateTime,
      };
    })
    .sort((a, b) => a.averagePence - b.averagePence);
}

/** Fuel types that appear in the entries, most used first. */
export function fuelTypesUsed(entries: FuelEntry[]): string[] {
  const counts = new Map<string, number>();
  for (const e of sortEntries(entries)) counts.set(e.fuelType, (counts.get(e.fuelType) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

/** Highest and lowest confirmed tank MPG, ignoring very short tanks. */
export function bestAndWorst(tanks: Tank[]): { best: Tank | null; worst: Tank | null } {
  const ranked = confirmed(tanks).filter((t) => t.miles! >= MIN_MILES_FOR_RANKING);
  if (!ranked.length) return { best: null, worst: null };
  const sorted = ranked.slice().sort((a, b) => b.mpg! - a.mpg!);
  return { best: sorted[0], worst: sorted.length > 1 ? sorted[sorted.length - 1] : null };
}
