import { db } from '../db';

const ACTIVE_VEHICLE = 'activeVehicleId';

export async function getActiveVehicleId(): Promise<string | undefined> {
  return (await db.settings.get(ACTIVE_VEHICLE))?.value as string | undefined;
}

export async function setActiveVehicleId(id: string | undefined): Promise<void> {
  if (id) await db.settings.put({ key: ACTIVE_VEHICLE, value: id });
  else await db.settings.delete(ACTIVE_VEHICLE);
}
