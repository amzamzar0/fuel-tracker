import type { Station } from '../../domain/types';
import { db, newRecordBase } from '../db';

export async function listStations(): Promise<Station[]> {
  const all = await db.stations.toArray();
  return all.filter((s) => !s.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Finds a station by name (ignoring capitals and extra spaces) or creates it.
 * "texaco " and "Texaco" become the same station, which keeps price comparisons honest.
 */
export async function findOrCreateStation(rawName: string): Promise<Station | undefined> {
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (!name) return undefined;
  const existing = (await listStations()).find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const station: Station = { ...newRecordBase(), name };
  await db.stations.add(station);
  return station;
}
