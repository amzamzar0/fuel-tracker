/*
  Builds the structured summary that is sent to an AI provider.

  This is the ONLY data that leaves the device (plus the answers of tools the AI calls, which use
  the same privacy choices). It is a summary, not your database: no ids, no GPS, no station areas,
  and registration, notes and station names only if you switch them on.
  The Settings screen shows exactly this object under "Preview what will be shared".
*/
import { summarise } from '../domain/summary';
import { economyByCondition, economyByFuelType, monthlySpend, stationPrices, fuelTypesUsed } from '../domain/stats';
import { CATEGORIES } from '../domain/categories';
import type { Tank } from '../domain/mpg';
import type { SharingChoices } from './types';
import type { DataSnapshot } from './snapshot';

const round = (n: number | null | undefined, dp = 1): number | null => (n == null ? null : Math.round(n * 10 ** dp) / 10 ** dp);
const pounds = (pence: number | null | undefined): number | null => (pence == null ? null : Math.round(pence) / 100);

/** How many recent items of each kind go in the summary. Tools can fetch more on request. */
export const CONTEXT_LIMITS = { tanks: 12, months: 12, records: 20 };

/**
 * Station names are replaced with "Station A", "Station B"... unless you allow real names.
 * The letters follow the order stations were first used, so they stay the same between requests.
 */
export function stationLabeller(snapshot: DataSnapshot, sharing: SharingChoices): (id: string | undefined) => string | null {
  const byId = new Map(snapshot.stations.map((s) => [s.id, s]));
  const order: string[] = [];
  for (const e of snapshot.entries) if (e.stationId && !order.includes(e.stationId)) order.push(e.stationId);
  return (id) => {
    if (!id) return null;
    if (sharing.stationNames) return byId.get(id)?.name ?? 'Unknown station';
    const i = order.indexOf(id);
    return i < 0 ? 'Unknown station' : `Station ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`;
  };
}

/**
 * Puts real station names back into an answer, on this device only, so "Station B" reads
 * as "Tesco Extra" even though the AI never saw the name.
 */
export function restoreStationNames(text: string, snapshot: DataSnapshot, sharing: SharingChoices): string {
  if (sharing.stationNames) return text;
  const label = stationLabeller(snapshot, sharing);
  const names = new Map<string, string>();
  for (const s of snapshot.stations) {
    const l = label(s.id);
    if (l && l !== 'Unknown station') names.set(l, s.name);
  }
  return text.replace(/\bStation (\d+|[A-Z])\b/g, (m) => names.get(m) ?? m);
}

export function describeTank(t: Tank, sharing: SharingChoices, station: (id?: string) => string | null) {
  return {
    ended: t.endDateTime?.slice(0, 10) ?? null,
    status: t.status,
    miles: round(t.miles, 0),
    litres: round(t.litres, 2),
    mpg: round(t.mpg, 1),
    cost_gbp: pounds(t.costPence),
    pence_per_mile: round(t.costPerMilePence, 1),
    fuel_type: t.fuelType,
    driving: t.condition,
    partial_refills: t.partialCount,
    station: station(t.closing?.stationId),
    warnings: t.warnings.length ? t.warnings : undefined,
    notes: sharing.notes ? t.entries.map((e) => e.notes).filter(Boolean) : undefined,
  };
}

export function buildContext(snapshot: DataSnapshot, sharing: SharingChoices) {
  const { vehicle, entries, tanks } = snapshot;
  const s = summarise(entries, tanks);
  const station = stationLabeller(snapshot, sharing);
  const closed = tanks.filter((t) => t.closing);
  const fuelTypes = fuelTypesUsed(entries);

  return {
    units: 'UK miles, litres, UK MPG (4.54609 L per gallon), money in GBP (pounds), prices in pence per litre',
    today: snapshot.today,
    vehicle: vehicle
      ? {
          ...(sharing.vehicleDetails
            ? { make: vehicle.make, model: vehicle.model, year: vehicle.year ?? null, engine_cc: vehicle.engineSizeCc ?? null, fuel_type: vehicle.fuelType }
            : {}),
          ...(sharing.registration && vehicle.registration ? { registration: vehicle.registration } : {}),
          tank_capacity_litres: vehicle.tankCapacityLitres ?? null,
          ...(sharing.notes && vehicle.notes ? { notes: vehicle.notes } : {}),
        }
      : null,
    summary: {
      fill_ups: entries.length,
      average_mpg: round(s.averageMpg),
      confirmed_tanks: s.confirmedTankCount,
      total_miles: round(s.totalMiles, 0),
      total_fuel_spend_gbp: pounds(s.totalSpendPence),
      fuel_pence_per_mile: round(s.costPerMilePence),
      first_fill: entries.length ? entries.map((e) => e.dateTime).sort()[0].slice(0, 10) : null,
      last_fill: s.latestEntry?.dateTime.slice(0, 10) ?? null,
      note: 'average_mpg uses confirmed full-to-full tanks only, weighted by distance. Estimated tanks are excluded.',
    },
    recent_tanks: closed.slice(-CONTEXT_LIMITS.tanks).map((t) => describeTank(t, sharing, station)),
    current_tank: s.inProgress
      ? { since: s.inProgress.startDateTime?.slice(0, 10) ?? null, litres_added_since_full: round(s.inProgress.litres, 2), fill_ups: s.inProgress.entries.length }
      : null,
    monthly_fuel_spend: monthlySpend(entries)
      .slice(-CONTEXT_LIMITS.months)
      .map((m) => ({ month: m.month, gbp: pounds(m.pence), litres: round(m.litres, 1), fill_ups: m.fillUps })),
    economy_by_driving: economyByCondition(tanks).map((g) => ({ driving: g.key, mpg: round(g.mpg), miles: round(g.miles, 0), tanks: g.tanks })),
    economy_by_fuel_type: economyByFuelType(tanks).map((g) => ({ fuel_type: g.key, mpg: round(g.mpg), miles: round(g.miles, 0), tanks: g.tanks })),
    station_prices: fuelTypes.slice(0, 2).flatMap((ft) =>
      stationPrices(entries, ft).map((p) => ({
        station: station(p.stationId),
        fuel_type: ft,
        average_ppl: round(p.averagePence),
        visits: p.visits,
        last_visit: p.lastVisit.slice(0, 10),
      })),
    ),
    maintenance: sharing.maintenance
      ? snapshot.records
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, CONTEXT_LIMITS.records)
          .map((r) => ({
            date: r.date,
            category: CATEGORIES[r.category]?.label ?? r.category,
            title: r.title,
            cost_gbp: pounds(r.costPence),
            odometer: r.odometerMiles ?? null,
            ...(sharing.notes && r.notes ? { notes: r.notes } : {}),
          }))
      : 'not shared',
    reminders: sharing.reminders
      ? snapshot.reminders.map(({ reminder: r, status }) => ({
          title: r.title,
          category: CATEGORIES[r.category]?.label ?? r.category,
          due_date: r.dueDate ?? null,
          due_miles: r.dueOdometerMiles ?? null,
          status: status.state,
          summary: status.summary,
        }))
      : 'not shared',
  };
}

export type AIContext = ReturnType<typeof buildContext>;
