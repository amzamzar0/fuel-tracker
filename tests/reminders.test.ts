import { describe, expect, it } from 'vitest';
import { addMonths, daysBetween, latestMileage, nextDue, reminderStatus, sortReminders } from '../src/domain/reminders';
import { buildIcs } from '../src/domain/ics';
import type { Reminder } from '../src/domain/types';

function reminder(p: Partial<Reminder>): Reminder {
  return { id: 'r', createdAt: '', updatedAt: '', profileId: 'me', vehicleId: 'car', category: 'mot', title: 'MOT due', leadDays: 30, leadMiles: 500, ...p };
}

describe('dates', () => {
  it('counts whole days, ignoring clock changes', () => {
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // UK clocks change on 29 Mar 2026
    expect(daysBetween('2026-12-21', '2026-12-20')).toBe(-1);
  });
  it('adds months without spilling into the next month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 12)).toBe('2027-12-15');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });
});

describe('reminder status', () => {
  const today = '2026-12-21';
  it('is upcoming when far away', () => {
    const s = reminderStatus(reminder({ dueDate: '2027-06-01' }), null, today);
    expect(s.state).toBe('upcoming');
    expect(s.summary).toBe('in 162 days');
  });
  it('is due soon inside the lead time', () => {
    expect(reminderStatus(reminder({ dueDate: '2027-01-10' }), null, today).state).toBe('due-soon');
  });
  it('is overdue after the date', () => {
    const s = reminderStatus(reminder({ dueDate: '2026-12-01' }), null, today);
    expect(s.state).toBe('overdue');
    expect(s.summary).toBe('20 days overdue');
  });
  it('uses mileage, whichever comes first', () => {
    const r = reminder({ category: 'oil', dueDate: '2027-10-01', dueOdometerMiles: 30000 });
    expect(reminderStatus(r, 29700, today).state).toBe('due-soon');
    expect(reminderStatus(r, 30100, today).state).toBe('overdue');
    expect(reminderStatus(r, 30100, today).summary).toBe('in 284 days or 100 miles overdue');
    expect(reminderStatus(r, 20000, today).state).toBe('upcoming');
  });
  it('shows the target mileage when current mileage is unknown', () => {
    expect(reminderStatus(reminder({ dueOdometerMiles: 30000 }), null, today).summary).toBe('at 30,000 mi');
  });
  it('is done once completed', () => {
    expect(reminderStatus(reminder({ dueDate: '2026-01-01', completedAt: '2026-01-01' }), null, today).state).toBe('done');
  });
  it('sorts the most urgent first', () => {
    const items = [
      reminder({ id: 'a', dueDate: '2027-08-01' }),
      reminder({ id: 'b', dueDate: '2026-12-01' }),
      reminder({ id: 'c', dueDate: '2027-01-05' }),
    ].map((r) => ({ reminder: r, status: reminderStatus(r, null, today) }));
    expect(sortReminders(items).map((i) => i.reminder.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('repeating reminders', () => {
  it('keeps the anniversary for renewals done early', () => {
    const r = reminder({ category: 'mot', dueDate: '2027-03-15', repeatMonths: 12 });
    expect(nextDue(r, '2027-02-20', null)).toEqual({ dueDate: '2028-03-15' });
  });
  it('counts from the completion date and mileage for servicing', () => {
    const r = reminder({ category: 'service', dueDate: '2027-03-15', dueOdometerMiles: 40000, repeatMonths: 12, repeatMiles: 10000 });
    expect(nextDue(r, '2027-01-10', 38500)).toEqual({ dueDate: '2028-01-10', dueOdometerMiles: 48500 });
  });
  it('returns null when it does not repeat', () => {
    expect(nextDue(reminder({ repeatMonths: undefined }), '2027-01-01', null)).toBeNull();
  });
});

describe('current mileage', () => {
  it('takes the highest known reading', () => {
    const fuel = [{ odometerMiles: 25000 }, { odometerMiles: 25400 }, { odometerMiles: 99999, deletedAt: 'x' }] as never[];
    const records = [{ odometerMiles: 25100 }] as never[];
    expect(latestMileage({ currentMileage: 25200 } as never, fuel, records)).toBe(25400);
    expect(latestMileage(null, [], [])).toBeNull();
  });
});

describe('calendar file', () => {
  const ics = buildIcs({ uid: 'abc', title: 'MOT due, Ford Fiesta', date: '2027-03-15', alertDaysBefore: 7, now: new Date('2026-12-21T10:00:00Z') });
  it('is an all-day event on the due date', () => {
    expect(ics).toContain('DTSTART;VALUE=DATE:20270315');
    expect(ics).toContain('DTEND;VALUE=DATE:20270316');
    expect(ics).toContain('SUMMARY:MOT due\\, Ford Fiesta');
  });
  it('alerts at 9 AM, N days before', () => {
    expect(ics).toContain('TRIGGER:-P6DT15H');
  });
  it('uses CRLF line endings and short lines', () => {
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });
});
