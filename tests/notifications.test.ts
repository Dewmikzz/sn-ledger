import { expect, it } from 'vitest';
import { createDemoData } from '../src/domain';
import { scheduledReminders } from '../src/pushSchedule';

const date = '2026-11-24';
const data = createDemoData(date);
const at = (hour: number) => Date.parse(date + 'T' + String(hour).padStart(2, '0') + ':00:00+05:30');

it('prepares a monthly profit reminder using a Sri Lanka hour slot', () => {
  const reminders = scheduledReminders(at(6), data);
  expect(reminders).toHaveLength(1);
  expect(reminders[0]).toMatchObject({ id: 'profit:' + date + ':6', title: 'November 2026 estimated profit' });
  expect(reminders[0].body).toContain('10,465.00');
  expect(scheduledReminders(at(6) + 1000, data)[0].id).toBe(reminders[0].id);
});

it('prepares cheque reminders only at 7, 8, 9 and 10', () => {
  for (const hour of [7, 8, 9, 10]) {
    expect(scheduledReminders(at(hour), data).filter(alert => alert.kind === 'cheque').map(alert => alert.id))
      .toEqual(['cheque:' + date + ':' + hour]);
  }
  expect(scheduledReminders(at(11), data).some(alert => alert.kind === 'cheque')).toBe(false);
  expect(scheduledReminders(at(8), { ...data, events: [] }).some(alert => alert.kind === 'cheque')).toBe(false);
});
