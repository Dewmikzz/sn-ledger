import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays } from './domain';
import { calendarMonth } from './salesSummary';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dayLabel = new Intl.DateTimeFormat('en-GB', {dateStyle:'full', timeZone:'UTC'});

export function WorkCalendar({ date, today, pendingCheques, onSelect }: {
  date: string; today: string; pendingCheques: ReadonlyMap<string, number>; onSelect: (date: string) => void;
}) {
  const selectedMonth = date.slice(0, 7);
  const [browsed, setBrowsed] = useState({ selected: date, month: selectedMonth });
  const dateChanged = browsed.selected !== date;
  if (dateChanged) setBrowsed({ selected: date, month: selectedMonth });
  const month = calendarMonth(dateChanged ? selectedMonth : browsed.month);
  const leadingDays = (new Date(month.from + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const days = Array.from({length:Number(month.to.slice(-2))}, (_, i) => addDays(month.from, i));
  const hasPendingCheques = days.some(day => pendingCheques.has(day));

  function moveMonth(offset: number) {
    const first = new Date(month.from + 'T12:00:00Z');
    first.setUTCMonth(first.getUTCMonth() + offset);
    const year = first.getUTCFullYear();
    if (year < 1000 || year > 9999) return;
    setBrowsed({ selected: date, month: first.toISOString().slice(0, 7) });
  }

  return <section className="dashboard-panel work-calendar" aria-labelledby="work-calendar-title">
    <div className="dashboard-panel-heading">
      <h3 id="work-calendar-title">Work calendar</h3>
      <span className="dashboard-icon"><CalendarDays size={18}/></span>
    </div>
    <div className="calendar-month">
      <button type="button" className="icon-button" aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={17}/></button>
      <strong aria-live="polite">{month.label}</strong>
      <button type="button" className="icon-button" aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={17}/></button>
    </div>
    <div className="calendar-days" role="group" aria-label={month.label + ' business dates'}>
      {weekdays.map(day => <span className="calendar-weekday" key={day} aria-hidden="true">{day}</span>)}
      {days.map((day, index) => {
        const count = pendingCheques.get(day) ?? 0;
        const pending = count === 1 ? '1 cheque to deposit' : `${count} cheques to deposit`;
        return <button
          type="button"
          className="calendar-date"
          key={day}
          aria-pressed={day === date}
          aria-current={day === today ? 'date' : undefined}
          aria-label={dayLabel.format(new Date(day + 'T12:00:00Z')) + (count ? ', ' + pending : '')}
          style={index === 0 ? {gridColumnStart:leadingDays + 1} : undefined}
          onClick={() => onSelect(day)}
        >
          {Number(day.slice(-2))}
          {count > 0 && <span aria-hidden="true" className="calendar-cheque-dot"/>}
        </button>;
      })}
    </div>
    <div className="calendar-footer">
      {hasPendingCheques && <span><i aria-hidden="true" className="calendar-cheque-dot"/>Cheques to deposit</span>}
      <button type="button" className="button ghost" onClick={() => {
        onSelect(today);
        setBrowsed({ selected: today, month: today.slice(0, 7) });
      }}>Today</button>
    </div>
  </section>;
}
