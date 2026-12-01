import { useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Check, Wallet } from 'lucide-react';
import { buildCashRange, businessDate, cashPeriodError, createDayClose, money, toMinor, type DayClose, type DerivedLedger, type LedgerData, type OperatorId } from './domain';
import { Field, Modal } from './forms';

const periods = [
  ['today', 'Today'],
  ['date', 'Selected date'],
  ['range', 'Date range'],
] as const;
type Period = (typeof periods)[number][0];

interface Props {
  data: LedgerData;
  ledger: DerivedLedger;
  date: string;
  route: string;
  operatorId: OperatorId;
  deviceId: string;
  onClose: () => void;
  onSave: (close: DayClose) => Promise<void>;
}

function displayDate(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function CashReconciliation({data, ledger, date, route, operatorId, deviceId, onClose, onSave}: Props) {
  const today = businessDate();
  const [period, setPeriod] = useState<Period>(date < today ? 'date' : 'today');
  const [selected, setSelected] = useState(date <= today ? date : today);
  const [from, setFrom] = useState(date <= today ? date : today);
  const [to, setTo] = useState(today);
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = period === 'today' ? today : period === 'date' ? selected : from;
  const end = period === 'range' ? to : start;
  const dateError = cashPeriodError(start, end, today);
  const report = useMemo(() => dateError ? null : buildCashRange(data, start, end, {route: route || undefined}, ledger),
    [data, start, end, route, ledger, dateError]);
  const saved = report?.originalClose;
  const salesError = report?.salesTotalTooLow ? 'Update any daily sales totals below the recorded invoices before saving a cash count.' : '';
  let countedCash: number | undefined = saved?.countedCash;
  if (!saved && count.trim()) {
    try { countedCash = toMinor(count); } catch { /* Show validation when the amount is submitted. */ }
  }
  const difference = report && countedCash !== undefined ? countedCash - report.expectedCash : undefined;

  function resetCount() {
    setCount('');
    setNote('');
    setError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report || saved || salesError || busy) return;
    setBusy(true);
    setError('');
    try {
      const counted = toMinor(count);
      // Keep the existing key for daily cash closes.
      const key = start === end ? [start, route, ''] : ['cash-range', start, end, route, ''];
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(key)));
      const id = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      await onSave(createDayClose(data, {
        id, date: start, operatorId, deviceId, createdAt: new Date().toISOString(), countedCash: counted,
        ...(start !== end ? {throughDate: end} : {}), ...(route ? {route} : {}), note: note.trim(),
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the cash count. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="Cash reconciliation" subtitle={route ? `Route · ${route}` : 'All routes'} onClose={onClose}>
    <form className="action-form cash-reconciliation-form" onSubmit={save}>
      <div className="modal-body cash-reconciliation-body">
        <div className="cash-periods" role="group" aria-label="Reconciliation period">
          {periods.map(([key, label]) => <button key={key} type="button" aria-pressed={period === key} disabled={busy} onClick={() => {
            if (key !== period) { setPeriod(key); resetCount(); }
          }}>{label}</button>)}
        </div>
        {period === 'date' && <Field label="Reconciliation date"><input type="date" max={today} value={selected} disabled={busy} onChange={event => {setSelected(event.target.value); resetCount();}} required/></Field>}
        {period === 'range' && <div className="cash-range-fields">
          <Field label="Start date"><input type="date" max={today} value={from} disabled={busy} onChange={event => {setFrom(event.target.value); resetCount();}} required/></Field>
          <Field label="End date"><input type="date" min={from || undefined} max={today} value={to} disabled={busy} onChange={event => {setTo(event.target.value); resetCount();}} required/></Field>
        </div>}
        {dateError && <p className="error-text" role="alert">{dateError}</p>}
        {report && <>
          <section className="cash-expected" aria-label="Expected cash">
            <div className="cash-expected-icon"><Wallet size={21}/></div>
            <div><span>Expected cash</span><strong>{money(report.expectedCash)}</strong>
              <p><CalendarDays size={14}/>{displayDate(start)}{start !== end && ` – ${displayDate(end)}`}</p>
            </div>
          </section>
          <dl className="cash-breakdown">
            <div><dt>Cash from sales</dt><dd>{money(report.cashFromInvoices)}</dd></div>
            <div><dt>Cash collected on credit</dt><dd>{money(report.cashFromCollections)}</dd></div>
          </dl>
          {saved ? <div className="cash-saved">
            <p><Check size={17}/> Cash count saved</p>
            <dl className="cash-breakdown">
              <div><dt>Expected when saved</dt><dd>{money(saved.snapshot.expectedCash)}</dd></div>
              <div><dt>Cash counted</dt><dd>{money(saved.countedCash)}</dd></div>
            </dl>
            {saved.note && <p className="cash-saved-note">{saved.note}</p>}
          </div> : <Field label="Cash counted (Rs.)"><input inputMode="decimal" name="count" placeholder="0.00" required disabled={busy} value={count} onChange={event => {setCount(event.target.value); setError('');}}/></Field>}
          <div className="cash-difference" data-status={difference === undefined ? 'empty' : difference < 0 ? 'short' : 'balanced'}>
            <span>{difference === undefined ? 'Difference' : difference === 0 ? 'Balanced' : difference < 0 ? 'Short by' : 'Extra cash'}</span>
            <strong>{difference === undefined ? '—' : money(Math.abs(difference))}</strong>
          </div>
          {!saved && <><Field label="Note (optional)"><textarea name="note" rows={2} maxLength={500} disabled={busy} value={note} onChange={event => setNote(event.target.value)}/></Field>
            <p className="muted cash-tip">Sync entries from other devices before saving. Use the total cash counted across all days in the selected period.</p>
          </>}
          {salesError && <p className="error-text" role="alert">{salesError}</p>}
        </>}
        {error && <p role="alert" className="error-text">{error}</p>}
      </div>
      <div className="modal-footer">
        {saved ? <button type="button" className="button secondary" onClick={onClose}>Done</button> :
          <button type="submit" className="button primary" disabled={busy || !report || !!salesError}>{busy ? 'Saving…' : 'Save cash count'}</button>}
      </div>
    </form>
  </Modal>;
}
