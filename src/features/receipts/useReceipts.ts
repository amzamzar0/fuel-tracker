import { useLive } from '../../data/useLive';
import { db } from '../../data/db';
import { listVehicles } from '../../data/repositories/vehicles';
import { listPeople } from '../../data/repositories/people';
import { listIncomes, listTrips, recordIdsWithPhotos } from '../../data/repositories/receipts';
import type { FuelEntry, Income, MaintenanceRecord, Profile, Trip, Vehicle } from '../../domain/types';

export interface ReceiptsData {
  loading: boolean;
  people: Profile[];
  vehicles: Vehicle[];
  entries: FuelEntry[];
  records: MaintenanceRecord[];
  trips: Trip[];
  incomes: Income[];
  photoIds: Set<string>;
}

/** Everything the Receipts and tax screen needs, kept live. */
export function useReceiptsData(): ReceiptsData {
  return useLive(
    async () => ({
      loading: false,
      people: await listPeople(),
      vehicles: await listVehicles(),
      entries: (await db.fuelEntries.toArray()).filter((e) => !e.deletedAt),
      records: (await db.maintenanceRecords.toArray()).filter((r) => !r.deletedAt),
      trips: await listTrips(),
      incomes: await listIncomes(),
      photoIds: await recordIdsWithPhotos(),
    }),
    [],
    { loading: true, people: [], vehicles: [], entries: [], records: [], trips: [], incomes: [], photoIds: new Set<string>() } as ReceiptsData,
  );
}

const KEY = 'ft-receipts-person';
export const loadPersonPref = () => localStorage.getItem(KEY) ?? 'me';
export const savePersonPref = (id: string) => localStorage.setItem(KEY, id);

const REGION_KEY = 'ft-tax-region';
export const loadRegion = (): 'uk' | 'scotland' => (localStorage.getItem(REGION_KEY) === 'scotland' ? 'scotland' : 'uk');
export const saveRegion = (r: 'uk' | 'scotland') => localStorage.setItem(REGION_KEY, r);
