/*
  Stage 8 checks: years of real-looking data, entered out of order.
  These guard the promises that matter most: no litres are ever dropped,
  results don't depend on the order things were typed in, and it stays fast.
*/
import { describe, expect, it } from 'vitest';
import { calculateTanks } from '../src/domain/mpg';
import type { FuelEntry } from '../src/domain/types';

// Small seeded random generator, so the test is the same every run.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

/** About 10 years of fill-ups: mostly full, some partials, some missed fills. */
function history(count: number, seed = 42): FuelEntry[] {
  const r = rng(seed);
  const entries: FuelEntry[] = [];
  let odo = 12000;
  let t = Date.UTC(2017, 0, 1);
  for (let i = 0; i < count; i++) {
    odo += Math.round(150 + r() * 300);
    t += Math.round((2 + r() * 6) * 86400000);
    const full = r() > 0.2;
    const litres = Math.round((full ? 30 + r() * 15 : 5 + r() * 15) * 100) / 100;
    entries.push({
      id: `e${i}`,
      createdAt: '',
      updatedAt: '',
      vehicleId: 'car',
      dateTime: new Date(t).toISOString().slice(0, 16),
      odometerMiles: odo,
      litres,
      isFull: full,
      fuelType: 'E10',
      pricePerLitrePence: 140,
      totalPence: Math.round(litres * 140),
      onReserve: false,
      missedPrevious: r() < 0.02,
    });
  }
  return entries;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

describe('ten years of data', () => {
  const entries = history(1500);
  const tanks = calculateTanks(entries, { tankCapacityLitres: 50 });

  it('accounts for every litre exactly once', () => {
    const counted = tanks.flatMap((t) => t.entries.map((e) => e.id));
    expect(new Set(counted).size).toBe(counted.length); // nothing counted twice
    const inTanks = tanks.reduce((s, t) => s + t.litres, 0);
    const baselineFirstFull = entries.find((e) => e.isFull)!;
    const all = entries.reduce((s, e) => s + e.litres, 0);
    // Every entry is in exactly one tank (the first full fill opens the baseline).
    expect(counted.length).toBe(entries.length);
    expect(round(inTanks)).toBe(round(all));
    expect(baselineFirstFull).toBeDefined();
  });

  it('gives the same answers whatever order entries were typed in', () => {
    const shuffled = [...entries].sort(() => 0.5 - Math.random());
    const again = calculateTanks(shuffled, { tankCapacityLitres: 50 });
    expect(again.map((t) => [t.id, t.status, t.mpg])).toEqual(tanks.map((t) => [t.id, t.status, t.mpg]));
  });

  it('only gives MPG for full-to-full tanks with a known distance', () => {
    for (const t of tanks) {
      if (t.status === 'confirmed') {
        expect(t.closing?.isFull).toBe(true);
        expect(t.miles).toBeGreaterThan(0);
        expect(t.mpg).toBeGreaterThan(0);
      }
      if (t.status === 'not-calculable' || t.status === 'in-progress' || t.status === 'baseline') {
        expect(t.mpg).toBeNull();
      }
    }
    expect(tanks.some((t) => t.status === 'not-calculable')).toBe(true); // missed fills were caught
  });

  it('deleting one entry in the middle only changes the tanks around it', () => {
    const removed = entries.filter((e) => e.id !== 'e700');
    const after = calculateTanks(removed, { tankCapacityLitres: 50 });
    const before = new Map(tanks.map((t) => [t.id, t.mpg]));
    const changed = after.filter((t) => before.get(t.id) !== t.mpg);
    expect(changed.length).toBeLessThanOrEqual(2);
  });

  it('works out ten years in well under a second', () => {
    const big = history(1500, 7);
    const start = performance.now();
    for (let i = 0; i < 10; i++) calculateTanks(big, { tankCapacityLitres: 50 });
    const each = (performance.now() - start) / 10;
    expect(each).toBeLessThan(100);
  });
});
