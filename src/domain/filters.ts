/* Filtering the fuel history. Pure function so it can be tested. */
import type { FuelEntry } from './types';

export interface FuelFilter {
  from?: string; // 'YYYY-MM-DD', inclusive
  to?: string; // 'YYYY-MM-DD', inclusive
  stationId?: string;
  fuelType?: string;
  fill: 'all' | 'full' | 'partial';
}

export const NO_FILTER: FuelFilter = { fill: 'all' };

/** True when anything other than "show everything" is selected. */
export function isFiltered(f: FuelFilter): boolean {
  return !!(f.from || f.to || f.stationId || f.fuelType || f.fill !== 'all');
}

export function filterEntries(entries: FuelEntry[], f: FuelFilter): FuelEntry[] {
  return entries.filter((e) => {
    const day = e.dateTime.slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (f.stationId && e.stationId !== f.stationId) return false;
    if (f.fuelType && e.fuelType !== f.fuelType) return false;
    if (f.fill === 'full' && !e.isFull) return false;
    if (f.fill === 'partial' && e.isFull) return false;
    return true;
  });
}
