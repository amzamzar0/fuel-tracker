/*
  Reminder logic: what is due, how soon, and when the next one falls after you complete it.
  Dates are plain 'YYYY-MM-DD' strings and are compared as whole days, so time zones and
  clock changes can't shift a due date by a day.
*/
import type { FuelEntry, MaintenanceRecord, Reminder, Vehicle } from './types';
import { CATEGORIES } from './categories';

export type ReminderState = 'overdue' | 'due-soon' | 'upcoming' | 'done';

export interface ReminderStatus {
  state: ReminderState;
  daysLeft: number | null; // negative when overdue
  milesLeft: number | null; // negative when overdue
  /** Plain-English summary, e.g. "in 12 days" or "500 miles overdue". */
  summary: string;
}

/** Today's date as 'YYYY-MM-DD' in local time. */
export function todayIso(now = new Date()): string {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

export function daysBetween(fromIso: string, toIso: string): number {
  return dayNumber(toIso) - dayNumber(fromIso);
}

/** Adds months, keeping the day where possible: 31 Jan + 1 month = 28 or 29 Feb. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * Works out whether a reminder is overdue, due soon or upcoming.
 * With both a date and a mileage, whichever is more urgent wins.
 */
export function reminderStatus(r: Reminder, currentMiles: number | null, today: string): ReminderStatus {
  if (r.completedAt) return { state: 'done', daysLeft: null, milesLeft: null, summary: 'Done' };
  const daysLeft = r.dueDate ? daysBetween(today, r.dueDate) : null;
  const milesLeft = r.dueOdometerMiles != null && currentMiles != null ? r.dueOdometerMiles - currentMiles : null;

  const overdue = (daysLeft != null && daysLeft < 0) || (milesLeft != null && milesLeft < 0);
  const soon = (daysLeft != null && daysLeft <= r.leadDays) || (milesLeft != null && milesLeft <= r.leadMiles);
  const state: ReminderState = overdue ? 'overdue' : soon ? 'due-soon' : 'upcoming';

  const parts: string[] = [];
  if (daysLeft != null) {
    parts.push(daysLeft === 0 ? 'today' : daysLeft > 0 ? `in ${plural(daysLeft, 'day')}` : `${plural(-daysLeft, 'day')} overdue`);
  }
  if (milesLeft != null) {
    parts.push(milesLeft >= 0 ? `in ${plural(milesLeft, 'mile')}` : `${plural(-milesLeft, 'mile')} overdue`);
  } else if (r.dueOdometerMiles != null) {
    parts.push(`at ${r.dueOdometerMiles.toLocaleString('en-GB')} mi`);
  }
  return { state, daysLeft, milesLeft, summary: parts.join(' or ') || 'No due date' };
}

const STATE_ORDER: Record<ReminderState, number> = { overdue: 0, 'due-soon': 1, upcoming: 2, done: 3 };

/** Most urgent first: overdue, then due soon, then by date. */
export function sortReminders<T extends { reminder: Reminder; status: ReminderStatus }>(items: T[]): T[] {
  return items.slice().sort((a, b) => {
    const byState = STATE_ORDER[a.status.state] - STATE_ORDER[b.status.state];
    if (byState) return byState;
    const ad = a.status.daysLeft ?? Infinity;
    const bd = b.status.daysLeft ?? Infinity;
    if (ad !== bd) return ad - bd;
    return (a.status.milesLeft ?? Infinity) - (b.status.milesLeft ?? Infinity);
  });
}

/**
 * The next due date and mileage after completing a reminder, or null if it doesn't repeat.
 * Renewals (MOT, insurance, tax) keep their anniversary date; jobs like servicing count from when they were done.
 */
export function nextDue(r: Reminder, doneOn: string, doneAtMiles: number | null): { dueDate?: string; dueOdometerMiles?: number } | null {
  if (!r.repeatMonths && !r.repeatMiles) return null;
  const out: { dueDate?: string; dueOdometerMiles?: number } = {};
  if (r.repeatMonths) {
    const fromAnniversary = CATEGORIES[r.category].keepsAnniversary && r.dueDate;
    out.dueDate = addMonths(fromAnniversary ? r.dueDate! : doneOn, r.repeatMonths);
  }
  if (r.repeatMiles) {
    const base = doneAtMiles ?? r.dueOdometerMiles;
    if (base != null) out.dueOdometerMiles = base + r.repeatMiles;
  }
  return out;
}

/** The best known current mileage: the highest of the vehicle's own reading, fuel and maintenance odometers. */
export function latestMileage(vehicle: Vehicle | null | undefined, fuel: FuelEntry[], records: MaintenanceRecord[]): number | null {
  const readings = [
    vehicle?.currentMileage,
    ...fuel.filter((e) => !e.deletedAt).map((e) => e.odometerMiles),
    ...records.filter((r) => !r.deletedAt).map((r) => r.odometerMiles),
  ].filter((m): m is number => m != null);
  return readings.length ? Math.max(...readings) : null;
}
