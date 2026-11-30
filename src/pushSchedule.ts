import { businessDate, money, type LedgerData } from './domain';
import { calendarMonth, summarizeSales } from './salesSummary';
import { deriveLedger } from './domain';

export type Reminder = { id: string; kind: 'profit' | 'cheque'; title: string; body: string };
const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', hourCycle: 'h23' });

export function scheduledReminders(now: number, data: LedgerData): Reminder[] {
  const date = businessDate(now);
  const hour = Number(hourFormat.format(now));
  const month = calendarMonth(date);
  const ledger = deriveLedger(data);
  const { profit } = summarizeSales(data, month.from, month.to, '', '', ledger);
  const reminders: Reminder[] = [{
    id: `profit:${date}:${hour}`,
    kind: 'profit',
    title: `${month.label} estimated profit`,
    body: `${money(profit)} gross profit at 7% of sales.`,
  }];
  if (hour >= 7 && hour <= 10) {
    const due = ledger.cheques.filter(cheque => cheque.date === date && cheque.status === 'received');
    if (due.length) reminders.push({
      id: `cheque:${date}:${hour}`,
      kind: 'cheque',
      title: `Deposit ${due.length} ${due.length === 1 ? 'cheque' : 'cheques'} due today`,
      body: `${money(due.reduce((sum, cheque) => sum + cheque.amount, 0))} still to deposit.`,
    });
  }
  return reminders;
}
