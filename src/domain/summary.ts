/*
  Dashboard figures, built from the tanks. Only confirmed tanks feed MPG and cost-per-mile averages.
  Missing data gives null (shown as a dash), never an invented number.
*/
import type { FuelEntry } from './types';
import { sortEntries, type Tank } from './mpg';
import { ukMpg } from './units';

export interface FuelSummary {
  /** Weighted: total miles / total gallons over confirmed tanks. Not an average of averages. */
  averageMpg: number | null;
  confirmedTankCount: number;
  latestTank: Tank | null;
  totalMiles: number | null;
  totalSpendPence: number;
  /** Fuel cost per mile over confirmed tanks, in pence. */
  costPerMilePence: number | null;
  latestEntry: FuelEntry | null;
  inProgress: Tank | null;
}

export function summarise(entries: FuelEntry[], tanks: Tank[]): FuelSummary {
  const live = sortEntries(entries);
  const confirmed = tanks.filter((t) => t.status === 'confirmed' && t.miles != null);
  const miles = confirmed.reduce((a, t) => a + t.miles!, 0);
  const litres = confirmed.reduce((a, t) => a + t.litres, 0);
  const cost = confirmed.reduce((a, t) => a + t.costPence, 0);

  const closed = tanks.filter((t) => t.closing);
  const odometers = live.map((e) => e.odometerMiles).filter((m): m is number => m != null);
  let totalMiles: number | null = null;
  if (odometers.length >= 2) {
    totalMiles = Math.max(...odometers) - Math.min(...odometers);
  } else {
    const trips = live.slice(1).map((e) => e.tripMiles).filter((m): m is number => m != null);
    totalMiles = trips.length ? trips.reduce((a, b) => a + b, 0) : null;
  }

  return {
    averageMpg: confirmed.length ? ukMpg(miles, litres) : null,
    confirmedTankCount: confirmed.length,
    latestTank: closed.length ? closed[closed.length - 1] : null,
    totalMiles,
    totalSpendPence: live.reduce((a, e) => a + e.totalPence, 0),
    costPerMilePence: miles > 0 ? cost / miles : null,
    latestEntry: live.length ? live[live.length - 1] : null,
    inProgress: tanks.find((t) => t.status === 'in-progress') ?? null,
  };
}
