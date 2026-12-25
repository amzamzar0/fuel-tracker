/*
  Free insights: simple rules over your own figures. No AI, no internet, no cost.
  They show on the Dashboard whether AI is on or off.
  Every number here comes from the app's engine; nothing is guessed.
*/
import { summarise } from '../domain/summary';
import { stationPrices, fuelTypesUsed, monthlySpend } from '../domain/stats';
import { formatMpg, formatPounds, formatNumber } from '../domain/units';
import { daysBetween } from '../domain/reminders';
import type { DataSnapshot } from './snapshot';

export interface Insight {
  id: string;
  tone: 'good' | 'warn' | 'info';
  text: string;
}

/** How far a tank must be from your average before it is worth mentioning. */
export const MPG_CHANGE_THRESHOLD = 0.1; // 10%
/** Minimum confirmed tanks before comparisons mean anything. */
export const MIN_TANKS = 3;

export function buildInsights(s: DataSnapshot, stationName: (id: string) => string = () => 'one station'): Insight[] {
  const out: Insight[] = [];
  const summary = summarise(s.entries, s.tanks);
  const confirmed = s.tanks.filter((t) => t.status === 'confirmed' && t.mpg != null);

  // 1. Latest tank compared with your average (needs a few tanks to be meaningful).
  const latest = summary.latestTank;
  if (latest?.status === 'confirmed' && latest.mpg != null && summary.averageMpg != null && confirmed.length >= MIN_TANKS) {
    const change = (latest.mpg - summary.averageMpg) / summary.averageMpg;
    if (change >= MPG_CHANGE_THRESHOLD)
      out.push({ id: 'latest-up', tone: 'good', text: `Your last tank did ${formatMpg(latest.mpg)} MPG, ${Math.round(change * 100)}% better than your ${formatMpg(summary.averageMpg)} MPG average.` });
    else if (change <= -MPG_CHANGE_THRESHOLD)
      out.push({ id: 'latest-down', tone: 'warn', text: `Your last tank did ${formatMpg(latest.mpg)} MPG, ${Math.round(-change * 100)}% below your ${formatMpg(summary.averageMpg)} MPG average. Short trips, cold weather, tyre pressure or heavy traffic can all cause this.` });
  }

  // 2. Cheapest regular station versus where you usually fill up.
  const mainFuel = fuelTypesUsed(s.entries)[0];
  if (mainFuel) {
    const prices = stationPrices(s.entries, mainFuel).filter((p) => p.visits >= 2);
    if (prices.length >= 2) {
      const cheapest = prices[0];
      const usual = prices.slice().sort((a, b) => b.visits - a.visits)[0];
      const gap = usual.averagePence - cheapest.averagePence;
      if (usual.stationId !== cheapest.stationId && gap >= 1) {
        const tankLitres = s.vehicle?.tankCapacityLitres ?? 40;
        out.push({
          id: 'cheaper-station',
          tone: 'info',
          text: `${stationName(cheapest.stationId)} has averaged ${formatNumber(gap, 1)}p per litre less than ${stationName(usual.stationId)}, your usual stop. That's about ${formatPounds(Math.round(gap * tankLitres))} on ${formatNumber(tankLitres)} litres.`,
        });
      }
    }
  }

  // 3. Spend this month so far versus the same point last month is noisy; compare whole months instead.
  const months = monthlySpend(s.entries);
  if (months.length >= 3) {
    const [prev, last] = months.slice(-3, -1);
    if (prev.pence > 0 && last.pence > 0) {
      const change = (last.pence - prev.pence) / prev.pence;
      if (Math.abs(change) >= 0.25)
        out.push({ id: 'month-spend', tone: change > 0 ? 'warn' : 'good', text: `Fuel spend in ${monthName(last.month)} was ${formatPounds(last.pence)}, ${change > 0 ? 'up' : 'down'} ${Math.round(Math.abs(change) * 100)}% on ${monthName(prev.month)}.` });
    }
  }

  // 4. Tanks that couldn't be calculated, with the usual reason.
  const doubtful = s.tanks.filter((t) => t.status === 'estimated' || t.status === 'not-calculable').length;
  if (doubtful > 0)
    out.push({ id: 'doubtful', tone: 'info', text: `${doubtful} tank${doubtful === 1 ? " isn't" : "s aren't"} counted in your average because of missing or doubtful readings. Logging every fill-up with the odometer keeps figures accurate.` });

  // 5. Overdue reminders.
  const overdue = s.reminders.filter((r) => r.status.state === 'overdue');
  if (overdue.length) out.push({ id: 'overdue', tone: 'warn', text: `${overdue.map((r) => r.reminder.title).join(', ')} ${overdue.length === 1 ? 'is' : 'are'} overdue.` });

  // 6. Nothing logged for a while.
  const last = summary.latestEntry;
  if (last && daysBetween(last.dateTime.slice(0, 10), s.today) > 45)
    out.push({ id: 'stale', tone: 'info', text: `No fill-ups logged for ${daysBetween(last.dateTime.slice(0, 10), s.today)} days. Missing fills make the next tank's MPG impossible to work out.` });

  return out;
}

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long' });
}
