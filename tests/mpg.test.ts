import { describe, expect, it } from 'vitest';
import { calculateTanks, tankByEntryId } from '../src/domain/mpg';
import { summarise } from '../src/domain/summary';
import type { FuelEntry } from '../src/domain/types';
import { parseNumber, poundsToPence, pricePerLitreFrom, totalPenceFrom, ukMpg } from '../src/domain/units';

// Test helper: builds an entry with sensible defaults so each test only states what matters.
let n = 0;
function fill(p: Partial<FuelEntry> & { litres: number; isFull: boolean }): FuelEntry {
  n += 1;
  const day = String(n).padStart(2, '0');
  return {
    id: `e${n}`,
    createdAt: '',
    updatedAt: '',
    vehicleId: 'car',
    dateTime: `2026-01-${day}T12:00`,
    fuelType: 'E10',
    pricePerLitrePence: 140,
    totalPence: Math.round(p.litres * 140),
    onReserve: false,
    missedPrevious: false,
    ...p,
  };
}

describe('units', () => {
  it('uses UK gallons', () => {
    expect(ukMpg(4.54609 * 50, 4.54609)).toBeCloseTo(50 * 4.54609, 6); // 1 gallon
    expect(ukMpg(100, 4.54609)).toBeCloseTo(100, 6);
  });
  it('returns null instead of dividing by zero', () => {
    expect(ukMpg(0, 10)).toBeNull();
    expect(ukMpg(100, 0)).toBeNull();
  });
  it('works out totals and prices in pence', () => {
    expect(totalPenceFrom(36.16, 142.9)).toBe(5167);
    expect(pricePerLitreFrom(5167, 36.16)).toBe(142.9);
  });
  it('reads numbers as people type them', () => {
    expect(parseNumber('36.16')).toBe(36.16);
    expect(parseNumber(' 12,345 ')).toBe(12345);
    expect(parseNumber('142.9p')).toBe(142.9);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('1.2.3')).toBeNull();
    expect(poundsToPence('£54.59')).toBe(5459);
  });
});

describe('MPG engine', () => {
  it("combines partial refills: the Morrisons + Texaco example gives 50.0 MPG", () => {
    const tanks = calculateTanks([
      fill({ litres: 41.2, isFull: true, odometerMiles: 10000 }),
      fill({ litres: 2, isFull: false, odometerMiles: 10150 }),
      fill({ litres: 36.16, isFull: true, odometerMiles: 10420 }),
    ]);
    const tank = tanks.find((t) => t.status === 'confirmed')!;
    expect(tank.miles).toBe(420);
    expect(tank.litres).toBeCloseTo(38.16, 10);
    expect(tank.mpg!.toFixed(1)).toBe('50.0');
    expect(tank.partialCount).toBe(1);
  });

  it('never counts the opening full fill in the tank it opens', () => {
    const [, tank] = calculateTanks([
      fill({ litres: 99, isFull: true, odometerMiles: 0 }),
      fill({ litres: 40, isFull: true, odometerMiles: 400 }),
    ]);
    expect(tank.litres).toBe(40);
  });

  it('marks everything up to the first full fill as baseline with no MPG', () => {
    const tanks = calculateTanks([
      fill({ litres: 10, isFull: false, odometerMiles: 100 }),
      fill({ litres: 30, isFull: true, odometerMiles: 200 }),
    ]);
    expect(tanks).toHaveLength(1);
    expect(tanks[0].status).toBe('baseline');
    expect(tanks[0].mpg).toBeNull();
  });

  it('shows entries after the last full fill as in progress, without MPG', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 5, isFull: false, odometerMiles: 100 }),
    ]);
    const open = tanks.at(-1)!;
    expect(open.status).toBe('in-progress');
    expect(open.mpg).toBeNull();
    expect(open.litres).toBe(5);
  });

  it('gives no MPG with no full fill at all', () => {
    const tanks = calculateTanks([fill({ litres: 5, isFull: false, odometerMiles: 1 })]);
    expect(tanks[0].status).toBe('baseline');
  });

  it('supports trip-counter mode by adding the trip readings', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, tripMiles: 0 }),
      fill({ litres: 10, isFull: false, tripMiles: 120 }),
      fill({ litres: 30, isFull: true, tripMiles: 330 }),
    ]);
    const t = tanks[1];
    expect(t.status).toBe('confirmed');
    expect(t.distanceSource).toBe('trip');
    expect(t.miles).toBe(450);
    expect(t.mpg).toBeCloseTo(450 / (40 / 4.54609), 8);
  });

  it('prefers odometer readings when both ends have them', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 1000, tripMiles: 5 }),
      fill({ litres: 30, isFull: true, odometerMiles: 1400, tripMiles: 999 }),
    ]);
    expect(tanks[1].miles).toBe(400);
    expect(tanks[1].distanceSource).toBe('odometer');
  });

  it('falls back to trip readings when an odometer reading is missing', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 1000 }),
      fill({ litres: 30, isFull: true, tripMiles: 390 }),
    ]);
    expect(tanks[1].miles).toBe(390);
  });

  it('refuses to calculate when the distance is unknown', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 1000 }),
      fill({ litres: 30, isFull: true }),
    ]);
    expect(tanks[1].status).toBe('not-calculable');
    expect(tanks[1].mpg).toBeNull();
  });

  it('breaks the chain when a fill-up was missed, then starts again', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 35, isFull: true, odometerMiles: 800, missedPrevious: true }),
      fill({ litres: 36, isFull: true, odometerMiles: 1200 }),
    ]);
    expect(tanks[1].status).toBe('not-calculable');
    expect(tanks[1].warnings.join(' ')).toMatch(/missed/);
    expect(tanks[2].status).toBe('confirmed');
    expect(tanks[2].miles).toBe(400);
  });

  it('refuses to calculate when the odometer goes backwards', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 5000 }),
      fill({ litres: 30, isFull: true, odometerMiles: 4900 }),
    ]);
    expect(tanks[1].status).toBe('not-calculable');
  });

  it('marks out-of-order readings inside a tank as estimated', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 1000 }),
      fill({ litres: 5, isFull: false, odometerMiles: 1500 }),
      fill({ litres: 30, isFull: true, odometerMiles: 1400 }),
    ]);
    expect(tanks[1].status).toBe('estimated');
  });

  it('marks a "full" fill bigger than the tank as estimated', () => {
    const tanks = calculateTanks(
      [fill({ litres: 40, isFull: true, odometerMiles: 0 }), fill({ litres: 60, isFull: true, odometerMiles: 500 })],
      { tankCapacityLitres: 45 },
    );
    expect(tanks[1].status).toBe('estimated');
  });

  it('marks an unbelievable MPG as estimated', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 2, isFull: true, odometerMiles: 500 }), // a partial wrongly marked full
    ]);
    expect(tanks[1].status).toBe('estimated');
  });

  it('recalculates when a full fill is deleted: neighbouring tanks merge', () => {
    const entries = [
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 20, isFull: true, odometerMiles: 200 }),
      fill({ litres: 25, isFull: true, odometerMiles: 500 }),
    ];
    expect(calculateTanks(entries).filter((t) => t.status === 'confirmed')).toHaveLength(2);
    entries[1] = { ...entries[1], deletedAt: '2026-02-01' };
    const confirmed = calculateTanks(entries).filter((t) => t.status === 'confirmed');
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].miles).toBe(500);
    expect(confirmed[0].litres).toBe(25);
  });

  it('recalculates when an entry is edited', () => {
    const entries = [fill({ litres: 40, isFull: true, odometerMiles: 0 }), fill({ litres: 30, isFull: true, odometerMiles: 300 })];
    const before = calculateTanks(entries)[1].mpg!;
    entries[1] = { ...entries[1], odometerMiles: 450 };
    expect(calculateTanks(entries)[1].mpg!).toBeCloseTo(before * 1.5, 8);
  });

  it('orders by date, not by the order entries were typed in', () => {
    const a = fill({ litres: 40, isFull: true, odometerMiles: 0 });
    const b = fill({ litres: 2, isFull: false, odometerMiles: 150 });
    const c = fill({ litres: 36.16, isFull: true, odometerMiles: 420 });
    const tanks = calculateTanks([c, a, b]);
    expect(tanks[1].litres).toBeCloseTo(38.16, 10);
  });

  it('records on-reserve fills without changing the maths', () => {
    const plain = calculateTanks([fill({ litres: 40, isFull: true, odometerMiles: 0 }), fill({ litres: 30, isFull: true, odometerMiles: 300 })]);
    const reserve = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 30, isFull: true, odometerMiles: 300, onReserve: true }),
    ]);
    expect(reserve[1].mpg).toBeCloseTo(plain[1].mpg!, 10);
  });

  it('flags long tanks and mixed fuel without rejecting them', () => {
    const tanks = calculateTanks([
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 5, isFull: false, odometerMiles: 100, fuelType: 'E5' }),
      fill({ litres: 5, isFull: false, odometerMiles: 200 }),
      fill({ litres: 5, isFull: false, odometerMiles: 300 }),
      fill({ litres: 5, isFull: false, odometerMiles: 400 }),
      fill({ litres: 30, isFull: true, odometerMiles: 900 }),
    ]);
    expect(tanks[1].status).toBe('confirmed');
    expect(tanks[1].fuelType).toBe('mixed');
    expect(tanks[1].warnings.length).toBe(2);
  });

  it('maps each entry to its tank', () => {
    const entries = [fill({ litres: 40, isFull: true, odometerMiles: 0 }), fill({ litres: 30, isFull: true, odometerMiles: 300 })];
    const map = tankByEntryId(calculateTanks(entries));
    expect(map.get(entries[1].id)!.status).toBe('confirmed');
    expect(map.get(entries[0].id)!.status).toBe('baseline');
  });
});

describe('summary', () => {
  it('weights the average by distance instead of averaging tank MPGs', () => {
    const entries = [
      fill({ litres: 40, isFull: true, odometerMiles: 0 }),
      fill({ litres: 4.54609, isFull: true, odometerMiles: 30 }), // 30 mpg over 30 miles
      fill({ litres: 4.54609 * 10, isFull: true, odometerMiles: 530 }), // 50 mpg over 500 miles
    ];
    const s = summarise(entries, calculateTanks(entries));
    expect(s.averageMpg).toBeCloseTo(530 / 11, 8); // 48.2, not (30+50)/2 = 40
    expect(s.totalMiles).toBe(530);
  });

  it('leaves estimated and broken tanks out of averages, but counts all spend', () => {
    const entries = [
      fill({ litres: 40, isFull: true, odometerMiles: 0, totalPence: 5600 }),
      fill({ litres: 30, isFull: true, odometerMiles: 300, totalPence: 4200 }),
      fill({ litres: 2, isFull: true, odometerMiles: 800, totalPence: 280 }), // implausible -> estimated
    ];
    const s = summarise(entries, calculateTanks(entries));
    expect(s.confirmedTankCount).toBe(1);
    expect(s.averageMpg).toBeCloseTo(300 / (30 / 4.54609), 8);
    expect(s.totalSpendPence).toBe(5600 + 4200 + 280);
    expect(s.costPerMilePence).toBeCloseTo(4200 / 300, 8);
  });

  it('returns nulls, not zeros, with no data', () => {
    const s = summarise([], []);
    expect(s.averageMpg).toBeNull();
    expect(s.totalMiles).toBeNull();
    expect(s.costPerMilePence).toBeNull();
    expect(s.latestEntry).toBeNull();
  });
});
