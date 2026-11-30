import { useEffect, useState } from 'react';
import { Modal } from './forms';
import { money } from './domain';
import { watchStockAudit, type StockAuditReport, type StockAuditRow } from './stockStore';
import type { LedgerMode } from './store';

const auditDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

type Filter = 'Differences' | 'Extra' | 'Missing' | 'Pending' | 'All items';
const filters: Filter[] = ['Differences', 'Extra', 'Missing', 'Pending', 'All items'];

function status(row: StockAuditRow) {
  if (row.counted === null) return 'Pending';
  if (row.counted > row.expected) return 'Extra';
  if (row.counted < row.expected) return 'Missing';
  return 'Match';
}

export function StockAudit({ mode, onClose }: { mode: LedgerMode; onClose: () => void }) {
  const [audit, setAudit] = useState<StockAuditReport | null>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('Differences');
  useEffect(() => watchStockAudit(mode, result => { setAudit(result); setError(''); }, problem => setError(problem.message)), [mode]);

  const rows = audit?.rows ?? [];
  const extra = rows.filter(row => status(row) === 'Extra');
  const missing = rows.filter(row => status(row) === 'Missing');
  const countUnits = (items: StockAuditRow[]) => items.reduce((sum, row) => sum + Math.abs((row.counted ?? row.expected) - row.expected), 0);
  const countValue = (items: StockAuditRow[]) => items.reduce((sum, row) => sum + Math.abs((row.counted ?? row.expected) - row.expected) * row.cost, 0);
  const visible = rows.filter(row => filter === 'All items' || (filter === 'Differences' ? ['Extra', 'Missing'].includes(status(row)) : status(row) === filter));

  return <Modal title="Warehouse audit" subtitle={audit ? auditDate.format(new Date(audit.date+'T12:00:00Z')) : undefined} onClose={onClose} wide>
    <div className="modal-body">
      {error ? <p className="error-text" role="alert">{error}</p> : audit === undefined ? <p role="status">Loading warehouse audit…</p> : audit === null ? <p>No warehouse audit has been saved in this workspace.</p> : <>
        <dl className="audit-totals">
          <div><dt>Extra</dt><dd>{money(countValue(extra))}</dd><small>{countUnits(extra).toLocaleString()} units</small></div>
          <div><dt>Missing</dt><dd>{money(countValue(missing))}</dd><small>{countUnits(missing).toLocaleString()} units</small></div>
          <div><dt>Net adjustment</dt><dd>{money(countValue(extra) - countValue(missing))}</dd><small>At stock cost</small></div>
        </dl>
        <p className="field-help">{rows.length - rows.filter(row => row.counted === null).length} counted · {rows.filter(row => row.counted === null).length} pending. Values use the price recorded at audit time.</p>
        <div className="audit-filters" role="group" aria-label="Audit status">
          {filters.map(option => <button key={option} type="button" className={filter === option ? 'button primary' : 'button secondary'} aria-pressed={filter === option} onClick={() => setFilter(option)}>{option}</button>)}
        </div>
        {visible.length === 0 ? <p>No items in this view.</p> : <ul className="stock-history audit-rows">{visible.map(row => {
          const delta = row.counted === null ? null : row.counted - row.expected;
          const summary = status(row);
          return <li key={row.sku}><div><strong>{row.name}</strong><p>{row.sku} · Expected {row.expected.toLocaleString()} · Counted {row.counted?.toLocaleString() ?? '—'}</p></div>
            <div><strong className={summary === 'Missing' ? 'red-text' : summary === 'Extra' ? 'green-text' : ''}>{summary}{delta ? ` · ${delta > 0 ? '+' : ''}${delta.toLocaleString()}` : ''}</strong>
              {delta !== null && <p>{money(delta * row.cost)}</p>}</div></li>;
        })}</ul>}
      </>}
    </div>
  </Modal>;
}
