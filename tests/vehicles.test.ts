import { describe, expect, it } from 'vitest';
import type { FuelEntry, MaintenanceRecord, Vehicle } from '../src/domain/types';
import { bestOf, compareVehicles } from '../src/domain/compare';
import { nextFreeColour, vehicleColour, vehicleName, VEHICLE_COLOURS, withColours } from '../src/domain/vehicles';

const G = 4.54609;
let n = 0;
const car = (id: string, extra: Partial<Vehicle> = {}): Vehicle => ({ id, createdAt: '', updatedAt: '', make: 'Make', model: id, fuelType: 'E10', distanceMode: 'odometer', ...extra });
function fill(vehicleId: string, dateTime: string, litres: number, odo: number, ppl = 140, extra: Partial<FuelEntry> = {}): FuelEntry {
  n += 1;
  return { id: `e${n}`, createdAt: '', updatedAt: '', vehicleId, dateTime, litres, odometerMiles: odo, pricePerLitrePence: ppl, totalPence: Math.round(litres * ppl), fuelType: 'E10', isFull: true, onReserve: false, missedPrevious: false, ...extra };
}

// Car A: 50 mpg. Car B: 30 mpg, plus a £200 service.
const vehicles = [car('a'), car('b')];
const entries = [
  fill('a', '2025-06-01T09:00', 40, 1000),
  fill('a', '2026-06-01T09:00', 10 * G, 1500),
  fill('b', '2026-01-01T09:00', 40, 5000, 150),
  fill('b', '2026-02-01T09:00', 2, 5100, 150, { isFull: false }),
  fill('b', '2026-03-01T09:00', 10 * G - 2, 5300, 150),
];
const records: MaintenanceRecord[] = [
  { id: 'm', createdAt: '', updatedAt: '', profileId: 'me', vehicleId: 'b', category: 'service', title: 'Service', date: '2026-02-10', costPence: 20000 },
  { id: 'gone', createdAt: '', updatedAt: '', profileId: 'me', vehicleId: 'b', category: 'repair', title: 'Deleted', date: '2026-02-11', costPence: 99900, deletedAt: 'x' },
];

describe('comparing vehicles', () => {
  const [a, b] = compareVehicles(vehicles, entries, records);

  it('works out each vehicle from its own records only', () => {
    expect(a.averageMpg).toBeCloseTo(50, 5);
    expect(b.averageMpg).toBeCloseTo(30, 5); // the partial refill is included, not dropped
    expect(a.miles).toBe(500);
    expect(b.miles).toBe(300);
    expect(b.fillUps).toBe(3);
    expect(b.maintenancePence).toBe(20000); // deleted records ignored
  });

  it('adds maintenance into running cost per mile', () => {
    expect(b.fuelPencePerMile).toBeCloseTo((10 * G * 150) / 300, 2); // whole pence per receipt
    expect(b.runningPencePerMile).toBeCloseTo((Math.round(40 * 150) + Math.round(2 * 150) + Math.round((10 * G - 2) * 150) + 20000) / 300, 5);
  });

  it('limits to a period, using tanks that ended in it', () => {
    const [a12, b12] = compareVehicles(vehicles, entries, records, { from: '2026-04-01', to: '2026-12-31' });
    expect(a12.averageMpg).toBeCloseTo(50, 5); // tank started before the period but ended in it
    expect(b12.averageMpg).toBeNull();
    expect(b12.fuelSpendPence).toBe(0);
    expect(b12.maintenancePence).toBe(0);
  });

  it('gives nulls rather than guesses with too little data', () => {
    const [c] = compareVehicles([car('c')], [fill('c', '2026-01-01T09:00', 30, 100)], []);
    expect(c.averageMpg).toBeNull();
    expect(c.miles).toBeNull();
    expect(c.runningPencePerMile).toBeNull();
  });

  it('picks the best figure in the right direction', () => {
    const rows = compareVehicles(vehicles, entries, records);
    expect(bestOf(rows, (r) => r.averageMpg, true)).toBe('a');
    expect(bestOf(rows, (r) => r.fuelPencePerMile, false)).toBe('a');
    expect(bestOf(rows.slice(0, 1), (r) => r.averageMpg, true)).toBeNull(); // nothing to compare
    expect(bestOf(rows, () => 5, true)).toBeNull(); // a tie has no winner
  });
});

describe('vehicle names and colours', () => {
  it('names a vehicle by make and model', () => {
    expect(vehicleName({ make: 'Ford', model: 'Fiesta' })).toBe('Ford Fiesta');
  });
  it('keeps a chosen colour, or picks a steady one', () => {
    expect(vehicleColour({ id: 'x', colour: '#123456' })).toBe('#123456');
    expect(vehicleColour({ id: 'abc' })).toBe(vehicleColour({ id: 'abc' }));
    expect(VEHICLE_COLOURS).toContain(vehicleColour({ id: 'abc' }));
  });
  it('colours older vehicles without clashing with chosen ones', () => {
    const out = withColours([{ id: 'old1' }, { id: 'new', colour: VEHICLE_COLOURS[0] }, { id: 'old2' }]);
    expect(out.map((v) => v.colour)).toEqual([VEHICLE_COLOURS[1], VEHICLE_COLOURS[0], VEHICLE_COLOURS[2]]);
  });

  it('gives a new vehicle an unused colour', () => {
    expect(nextFreeColour([])).toBe(VEHICLE_COLOURS[0]);
    expect(nextFreeColour([{ id: '1', colour: VEHICLE_COLOURS[0] }])).toBe(VEHICLE_COLOURS[1]);
  });
});
