import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
import { createThermalPng } from './thermalPng';
import { download } from './download';
import { printThermalSlip } from './thermalPrint';
import { Modal } from './forms';
import { money } from './domain';
import { watchStockAudit, type StockAuditReport, type StockAuditRow } from './stockStore';
import type { LedgerMode } from './store';

const auditDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

type Filter = 'Differences' | 'Extra' | 'Missing' | 'Pending' | 'All items';
const filters: Filter[] = ['Differences', 'Extra', 'Missing', 'Pending', 'All items'];

function difference(row: StockAuditRow) {
  return row.counted === null ? null : row.counted - row.expected;
}

function status(row: StockAuditRow) {
  if (row.counted === null) return 'Pending';
  if (row.counted > row.expected) return 'Extra';
  if (row.counted < row.expected) return 'Missing';
  return 'Match';
}

export function StockAudit({ mode, onClose }: { mode: LedgerMode; onClose: () => void }) {
  const [audit, setAudit] = useState<StockAuditReport | null>();
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const printSource = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<Filter>('Differences');
  useEffect(() => watchStockAudit(mode, result => { setAudit(result); setError(''); }, problem => setError(problem.message)), [mode]);

  const rows = audit?.rows ?? [];
  const extra = rows.filter(row => status(row) === 'Extra');
  const missing = rows.filter(row => status(row) === 'Missing');
  const countUnits = (items: StockAuditRow[]) => items.reduce((sum, row) => sum + Math.abs((row.counted ?? row.expected) - row.expected), 0);
  const countValue = (items: StockAuditRow[]) => items.reduce((sum, row) => sum + Math.abs((row.counted ?? row.expected) - row.expected) * row.cost, 0);
  const visible = rows.filter(row => filter === 'All items' || (filter === 'Differences' ? ['Extra', 'Missing'].includes(status(row)) : status(row) === filter));

  const date = audit ? auditDate.format(new Date(audit.date + 'T12:00:00Z')) : undefined;
  const pending = rows.filter(row => row.counted === null).length;
  const totals = [
    { label: 'Extra', amount: countValue(extra), detail: `${countUnits(extra).toLocaleString()} units` },
    { label: 'Missing', amount: countValue(missing), detail: `${countUnits(missing).toLocaleString()} units` },
    { label: 'Net adjustment', amount: countValue(extra) - countValue(missing), detail: 'At stock cost' },
  ];

  const counts = `${rows.length - pending} counted · ${pending} pending`;
  const receiptRows = visible.map(row => {
    const delta = difference(row);
    return {
      name: row.name,
      sku: row.sku,
      counts: `Expected ${row.expected.toLocaleString()} · Counted ${row.counted?.toLocaleString() ?? '—'}`,
      result: status(row) + (delta ? ` · ${delta > 0 ? '+' : ''}${delta.toLocaleString()} units` : ''),
      amount: delta === null ? '' : money(delta * row.cost),
    };
  });

  async function exportImage() {
    if (!audit || !date || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const image = await createThermalPng({
        title: 'Warehouse audit',
        date,
        scope: filter,
        counts,
        totals: totals.map(total => ({ ...total, amount: money(total.amount) })),
        rows: receiptRows,
      });
      download(image, `warehouse-audit-${audit.date}-${filter.toLowerCase().replaceAll(' ', '-')}-80mm.png`);
    } catch (problem) {
      setExportError(problem instanceof Error ? problem.message : 'Could not export the audit image.');
    } finally {
      setExporting(false);
    }
  }

  return <Modal title="Warehouse audit" subtitle={date} onClose={onClose} wide>
    <div className="modal-body">
      {error ? <p className="error-text" role="alert">{error}</p> : audit === undefined ? <p role="status">Loading warehouse audit…</p> : audit === null ? <p>No warehouse audit has been saved in this workspace.</p> : <>
        <dl className="audit-totals">
          {totals.map(total => <div key={total.label}><dt>{total.label}</dt><dd>{money(total.amount)}</dd><small>{total.detail}</small></div>)}
        </dl>
        <p className="field-help">{rows.length - pending} counted · {pending} pending. Values use the price recorded at audit time.</p>
        <div className="audit-filters" role="group" aria-label="Audit status">
          {filters.map(option => <button key={option} type="button" className={filter === option ? 'button primary' : 'button secondary'} aria-pressed={filter === option} onClick={() => setFilter(option)}>{option}</button>)}
        </div>
        {visible.length === 0 ? <p>No items in this view.</p> : <ul className="stock-history audit-rows">{visible.map(row => {
          const delta = difference(row);
          const summary = status(row);
          return <li key={row.sku}><div><strong>{row.name}</strong><p>{row.sku} · Expected {row.expected.toLocaleString()} · Counted {row.counted?.toLocaleString() ?? '—'}</p></div>
            <div><strong className={summary === 'Missing' ? 'red-text' : summary === 'Extra' ? 'green-text' : ''}>{summary}{delta ? ` · ${delta > 0 ? '+' : ''}${delta.toLocaleString()}` : ''}</strong>
              {delta !== null && <p>{money(delta * row.cost)}</p>}</div></li>;
        })}</ul>}
      </>}
    </div>
    {audit && !error && <>
      <div className="modal-footer audit-actions">
        {exportError && <p role="alert" className="error-text">{exportError}</p>}
        <button type="button" className="button secondary" disabled={exporting} onClick={() => void exportImage()}><Download size={17}/>{exporting ? 'Creating PNG…' : 'Export 80 mm PNG'}</button>
        <button type="button" className="button primary" onClick={() => printThermalSlip(printSource.current)}><Printer size={17}/>Print 80 mm</button>
      </div>
      {createPortal(<div className="thermal-print-source" ref={printSource} aria-hidden="true">
        <article className="thermal-slip thermal-80 audit-slip">
          <header><strong>SI Ledger</strong><div>Warehouse audit</div><div>{date}</div></header>
          <dl>{totals.map(total => <div key={total.label}><dt>{total.label}<small>{total.detail}</small></dt><dd>{money(total.amount)}</dd></div>)}</dl>
          <p>{counts}</p>
          <h2>{filter}</h2>
          {receiptRows.length === 0 ? <p>No items in this view.</p> : <ul>{receiptRows.map(row => <li key={row.sku}>
            <strong>{row.name}</strong>
            <div>{row.sku}</div>
            <div>{row.counts}</div>
            <div className="audit-slip-result"><span>{row.result}</span>{row.amount && <strong>{row.amount}</strong>}</div>
          </li>)}</ul>}
        </article>
      </div>, document.body)}
    </>}
  </Modal>;
}
