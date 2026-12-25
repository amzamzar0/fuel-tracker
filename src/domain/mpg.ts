/*
  The MPG engine.

  A "tank" runs from one confirmed full fill to the next confirmed full fill.
  - Miles: closing odometer minus opening odometer (or the sum of trip readings).
  - Litres: every purchase AFTER the opening full fill, up to and including the closing one.
    Partial refills in between are always included, never thrown away.
  - UK MPG = miles / (litres / 4.54609).

  Nothing here is saved to the database. The app calls calculateTanks() with the raw entries
  whenever it needs results, so editing or deleting an old entry fixes every figure automatically.
  This file has no access to the screen, database or network, which is what makes it testable.
*/
import type { DrivingCondition, FuelEntry } from './types';
import { ukMpg } from './units';

export type TankStatus =
  | 'confirmed' // full to full, all data good: counts in averages
  | 'estimated' // full to full, but something looks doubtful: shown with "Est.", left out of averages
  | 'not-calculable' // a missed fill, unknown distance or odometer going backwards
  | 'in-progress' // after the latest full fill
  | 'baseline'; // before (and including) the very first full fill

export interface Tank {
  /** Stable id: the id of the entry that closes the tank, or 'in-progress' / 'baseline'. */
  id: string;
  status: TankStatus;
  /** Entries whose fuel is counted in this tank, oldest first. */
  entries: FuelEntry[];
  /** The full fill the tank starts from (its litres belong to the previous tank). */
  opening?: FuelEntry;
  /** The full fill that closes the tank. */
  closing?: FuelEntry;
  startDateTime?: string;
  endDateTime?: string;
  miles: number | null;
  distanceSource: 'odometer' | 'trip' | null;
  litres: number;
  costPence: number;
  mpg: number | null;
  costPerMilePence: number | null;
  /** 'mixed' when more than one fuel type went in. */
  fuelType: string;
  /** null when no entry recorded a condition; 'mixed' when they differ. */
  condition: DrivingCondition | null;
  partialCount: number;
  /** Plain-English explanations shown next to the tank. */
  warnings: string[];
}

export interface TankOptions {
  tankCapacityLitres?: number;
}

/** Believable range for a car. Results outside it are almost always a typing mistake. */
export const PLAUSIBLE_MPG = { min: 10, max: 120 };
/** A tank this long still gives a valid figure, but it covers a long period. */
export const LONG_TANK = { partials: 3, miles: 800 };

/** Oldest first. Date and time decide the order; odometer only breaks ties. */
export function sortEntries(entries: FuelEntry[]): FuelEntry[] {
  return entries
    .filter((e) => !e.deletedAt)
    .slice()
    .sort((a, b) => {
      const byDate = a.dateTime.localeCompare(b.dateTime);
      if (byDate !== 0) return byDate;
      return (a.odometerMiles ?? 0) - (b.odometerMiles ?? 0);
    });
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

function fuelTypeOf(entries: FuelEntry[]): string {
  const types = new Set(entries.map((e) => e.fuelType));
  return types.size === 1 ? [...types][0] : 'mixed';
}

function conditionOf(entries: FuelEntry[]): DrivingCondition | null {
  const set = new Set(entries.map((e) => e.drivingCondition).filter(Boolean) as DrivingCondition[]);
  if (set.size === 0) return null;
  return set.size === 1 ? [...set][0] : 'mixed';
}

function emptyTank(id: string, status: TankStatus, entries: FuelEntry[]): Tank {
  return {
    id,
    status,
    entries,
    startDateTime: entries[0]?.dateTime,
    endDateTime: entries[entries.length - 1]?.dateTime,
    miles: null,
    distanceSource: null,
    litres: sum(entries.map((e) => e.litres)),
    costPence: sum(entries.map((e) => e.totalPence)),
    mpg: null,
    costPerMilePence: null,
    fuelType: fuelTypeOf(entries),
    condition: conditionOf(entries),
    partialCount: entries.filter((e) => !e.isFull).length,
    warnings: [],
  };
}

/** Works out the miles for a tank, preferring odometer readings, else trip readings. */
function distanceFor(opening: FuelEntry, entries: FuelEntry[]): { miles: number | null; source: Tank['distanceSource']; problem?: string } {
  const closing = entries[entries.length - 1];
  if (opening.odometerMiles != null && closing.odometerMiles != null) {
    const miles = closing.odometerMiles - opening.odometerMiles;
    if (miles <= 0) {
      return { miles: null, source: null, problem: `The odometer goes from ${opening.odometerMiles} to ${closing.odometerMiles}, which is not forwards. Check those readings.` };
    }
    return { miles, source: 'odometer' };
  }
  if (entries.every((e) => e.tripMiles != null && e.tripMiles >= 0)) {
    const miles = sum(entries.map((e) => e.tripMiles!));
    return miles > 0 ? { miles, source: 'trip' } : { miles: null, source: null, problem: 'The trip readings add up to zero miles.' };
  }
  return { miles: null, source: null, problem: 'Distance unknown: an entry in this tank has no odometer or trip reading.' };
}

function closeTank(opening: FuelEntry, entries: FuelEntry[], options: TankOptions): Tank {
  const closing = entries[entries.length - 1];
  const tank = emptyTank(closing.id, 'confirmed', entries);
  tank.opening = opening;
  tank.closing = closing;
  tank.startDateTime = opening.dateTime;
  tank.endDateTime = closing.dateTime;

  const blockers: string[] = [];
  const doubts: string[] = [];

  // A forgotten fill-up means fuel went in that we never counted, so MPG would be too high.
  if (entries.some((e) => e.missedPrevious)) {
    blockers.push('A fill-up was missed in this period, so the litres used are unknown.');
  }

  const distance = distanceFor(opening, entries);
  if (distance.problem) blockers.push(distance.problem);
  tank.miles = distance.miles;
  tank.distanceSource = distance.source;

  // Odometer readings inside the tank should never go backwards.
  const readings = [opening, ...entries].map((e) => e.odometerMiles).filter((m): m is number => m != null);
  if (!distance.problem && readings.some((m, i) => i > 0 && m < readings[i - 1])) {
    doubts.push('Odometer readings inside this tank are out of order. One may be mistyped.');
  }

  // A "full" fill bigger than the tank can't be right.
  const cap = options.tankCapacityLitres;
  if (cap && closing.litres > cap * 1.05) {
    doubts.push(`The closing fill (${closing.litres} L) is more than the ${cap} L tank holds.`);
  }

  if (tank.miles != null) {
    tank.mpg = ukMpg(tank.miles, tank.litres);
    tank.costPerMilePence = tank.costPence / tank.miles;
    if (tank.mpg != null && (tank.mpg < PLAUSIBLE_MPG.min || tank.mpg > PLAUSIBLE_MPG.max)) {
      doubts.push(`${tank.mpg.toFixed(1)} MPG is outside the usual range. Check the litres and mileage.`);
    }
  }

  if (blockers.length) {
    tank.status = 'not-calculable';
    tank.mpg = null;
    tank.costPerMilePence = null;
    tank.warnings.push(...blockers);
  } else if (doubts.length) {
    tank.status = 'estimated';
    tank.warnings.push(...doubts);
  }

  // Informational only: the figure is still valid.
  if (tank.partialCount > LONG_TANK.partials || (tank.miles ?? 0) > LONG_TANK.miles) {
    tank.warnings.push('This tank covers a long period, so it shows an average over that whole stretch.');
  }
  if (tank.fuelType === 'mixed') {
    tank.warnings.push('More than one fuel type went into this tank.');
  }
  return tank;
}

/**
 * Splits a vehicle's fuel entries into tanks.
 * Returns tanks oldest first: an optional baseline, the closed tanks, then an optional in-progress tank.
 */
export function calculateTanks(allEntries: FuelEntry[], options: TankOptions = {}): Tank[] {
  const entries = sortEntries(allEntries);
  const tanks: Tank[] = [];
  let opening: FuelEntry | null = null;
  let current: FuelEntry[] = [];

  for (const entry of entries) {
    if (!opening) {
      // Still before the first full fill: we can't know how much was in the tank yet.
      current.push(entry);
      if (entry.isFull) {
        const base = emptyTank('baseline', 'baseline', current);
        base.warnings.push('Starting point. MPG is measured from your first full fill onwards.');
        tanks.push(base);
        opening = entry;
        current = [];
      }
      continue;
    }
    current.push(entry);
    if (entry.isFull) {
      tanks.push(closeTank(opening, current, options));
      opening = entry;
      current = [];
    }
  }

  if (!opening && current.length) {
    const base = emptyTank('baseline', 'baseline', current);
    base.warnings.push('No full fill yet. Fill to full once to start measuring MPG.');
    tanks.push(base);
  } else if (opening && current.length) {
    const open = emptyTank('in-progress', 'in-progress', current);
    open.opening = opening;
    open.startDateTime = opening.dateTime;
    open.warnings.push('MPG appears when you next fill to full.');
    tanks.push(open);
  }
  return tanks;
}

/** Looks up which tank each entry's fuel belongs to. The closing entry of a tank maps to that tank. */
export function tankByEntryId(tanks: Tank[]): Map<string, Tank> {
  const map = new Map<string, Tank>();
  for (const t of tanks) for (const e of t.entries) map.set(e.id, t);
  return map;
}

/** True when a partial fill was so large it was probably really a full fill. */
export function looksLikeFullFill(litres: number, tankCapacityLitres?: number): boolean {
  return !!tankCapacityLitres && litres >= tankCapacityLitres * 0.9;
}
