/*
  Tools the AI can call to get exact figures. Each one runs here, on your device, using the
  app's own MPG engine, so the AI never has to do the maths (or invent it).
  Results follow the same privacy choices as the summary.
*/
import { summarise } from '../domain/summary';
import { filterEntries, NO_FILTER } from '../domain/filters';
import { stationPrices } from '../domain/stats';
import { CATEGORIES } from '../domain/categories';
import type { AITool, SharingChoices } from './types';
import type { DataSnapshot } from './snapshot';
import { describeTank, stationLabeller } from './context';

const DATE = { type: 'string', description: 'Date as YYYY-MM-DD (inclusive)', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const range = { from: DATE, to: DATE };

export const TOOLS: AITool[] = [
  {
    name: 'fuel_economy',
    description:
      'Average UK MPG, miles, litres and fuel cost per mile for tanks that ENDED between two dates. Uses confirmed full-to-full tanks only, weighted by distance. Use this for any MPG figure.',
    parameters: { type: 'object', properties: range, required: ['from', 'to'], additionalProperties: false },
  },
  {
    name: 'fuel_spend',
    description: 'Total fuel spend in GBP, litres bought and number of fill-ups between two dates (every purchase counts, partial or full).',
    parameters: { type: 'object', properties: range, required: ['from', 'to'], additionalProperties: false },
  },
  {
    name: 'list_tanks',
    description: 'Every tank (full fill to full fill) that ended between two dates, with miles, litres, MPG, cost and status.',
    parameters: { type: 'object', properties: range, required: ['from', 'to'], additionalProperties: false },
  },
  {
    name: 'cost_totals',
    description: 'Maintenance and other vehicle costs (not fuel) between two dates, totalled by category.',
    parameters: { type: 'object', properties: range, required: ['from', 'to'], additionalProperties: false },
  },
  {
    name: 'station_prices',
    description: 'Litre-weighted average price per litre at each station for one fuel type, cheapest first.',
    parameters: {
      type: 'object',
      properties: { fuel_type: { type: 'string', description: 'e.g. E10, E5, Diesel' } },
      required: ['fuel_type'],
      additionalProperties: false,
    },
  },
];

const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Turns a tool call into a short label shown under the answer. */
export function describeCall(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  if (isDate(i.from) && isDate(i.to)) return `${name} (${i.from} to ${i.to})`;
  if (typeof i.fuel_type === 'string') return `${name} (${i.fuel_type})`;
  return name;
}

/** Runs one tool against the snapshot. Always returns JSON text; bad input gives an error object. */
export function runTool(snapshot: DataSnapshot, sharing: SharingChoices, name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const needsRange = name !== 'station_prices';
  if (needsRange && (!isDate(i.from) || !isDate(i.to))) return JSON.stringify({ error: 'from and to must be dates as YYYY-MM-DD' });
  const from = i.from as string;
  const to = i.to as string;
  const endedInRange = snapshot.tanks.filter((t) => {
    const end = t.endDateTime?.slice(0, 10);
    return t.closing && end != null && end >= from && end <= to;
  });
  const station = stationLabeller(snapshot, sharing);

  switch (name) {
    case 'fuel_economy': {
      // Reuse the dashboard's maths on just these tanks, so the figure matches the app exactly.
      const s = summarise([], endedInRange);
      const confirmed = endedInRange.filter((t) => t.status === 'confirmed' && t.miles != null);
      return JSON.stringify({
        from,
        to,
        average_mpg: r1(s.averageMpg),
        confirmed_tanks: s.confirmedTankCount,
        other_tanks_excluded: endedInRange.length - confirmed.length,
        miles: Math.round(confirmed.reduce((a, t) => a + t.miles!, 0)),
        litres: r1(confirmed.reduce((a, t) => a + t.litres, 0)),
        fuel_pence_per_mile: r1(s.costPerMilePence),
      });
    }
    case 'fuel_spend': {
      const list = filterEntries(snapshot.entries, { ...NO_FILTER, from, to });
      return JSON.stringify({
        from,
        to,
        total_gbp: list.reduce((a, e) => a + e.totalPence, 0) / 100,
        litres: r1(list.reduce((a, e) => a + e.litres, 0)),
        fill_ups: list.length,
      });
    }
    case 'list_tanks':
      return JSON.stringify({ from, to, tanks: endedInRange.map((t) => describeTank(t, sharing, station)) });
    case 'cost_totals': {
      if (!sharing.maintenance) return JSON.stringify({ error: 'The person has chosen not to share maintenance costs.' });
      const totals = new Map<string, { gbp: number; items: number }>();
      for (const r of snapshot.records) {
        if (r.date < from || r.date > to) continue;
        const label = CATEGORIES[r.category]?.label ?? r.category;
        const t = totals.get(label) ?? { gbp: 0, items: 0 };
        t.gbp += (r.costPence ?? 0) / 100;
        t.items += 1;
        totals.set(label, t);
      }
      const byCategory = [...totals].map(([category, t]) => ({ category, gbp: Math.round(t.gbp * 100) / 100, items: t.items }));
      return JSON.stringify({ from, to, total_gbp: Math.round(byCategory.reduce((a, c) => a + c.gbp, 0) * 100) / 100, by_category: byCategory });
    }
    case 'station_prices': {
      if (typeof i.fuel_type !== 'string') return JSON.stringify({ error: 'fuel_type is required' });
      return JSON.stringify({
        fuel_type: i.fuel_type,
        stations: stationPrices(snapshot.entries, i.fuel_type).map((p) => ({
          station: station(p.stationId),
          average_ppl: r1(p.averagePence),
          lowest_ppl: p.lowestPence,
          highest_ppl: p.highestPence,
          visits: p.visits,
        })),
      });
    }
    default:
      return JSON.stringify({ error: `Unknown tool ${name}` });
  }
}

