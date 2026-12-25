/* Business-use percentages for self-employed "actual costs" claims. */
import type { MaintenanceRecord, Vehicle } from './types';

const clamp = (p: number | undefined) => (p == null || Number.isNaN(p) ? undefined : Math.min(100, Math.max(0, p)));

/** A vehicle's business share (100 when not set). */
export function vehiclePercent(v: Pick<Vehicle, 'businessPercent'> | undefined): number {
  return clamp(v?.businessPercent) ?? 100;
}

/** A cost's business share: its own %, else its vehicle's %, else 100. */
export function recordBusinessPercent(r: Pick<MaintenanceRecord, 'businessPercent' | 'vehicleId'>, vehicles: Map<string, Vehicle>): number {
  return clamp(r.businessPercent) ?? vehiclePercent(r.vehicleId ? vehicles.get(r.vehicleId) : undefined);
}

/** The business part of an amount, in whole pence. */
export function businessShare(pence: number, percent: number): number {
  return Math.round((pence * percent) / 100);
}
