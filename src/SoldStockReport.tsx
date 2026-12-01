import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { businessDate } from './domain';
import { Field, Modal } from './forms';
import type { StockItem } from './inventory';
import { readSoldReport, type SoldReportRow } from './soldReport';
import { readSoldReportMovement, saveStockMovement } from './stockStore';
import type { LedgerMode } from './store';

type ReviewedRow = SoldReportRow & { item?: StockItem; issue?: string; recorded?: boolean };

export function SoldStockReport({ items, mode, onClose, notify }: {
  items: StockItem[]; mode: LedgerMode; onClose: () => void; notify: (text: string) => void;
}) {
  const [date, setDate] = useState(businessDate);
  const [file, setFile] = useState<File>();
  const [reviewed, setReviewed] = useState<ReviewedRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const id = 'sold-report-' + date;
  const pending = reviewed.filter(row => !row.recorded && !row.issue);
  const hasIssues = reviewed.some(row => row.issue);

  async function preview() {
    if (!file || busy) return;
    setBusy(true);
    setMessage('');
    setReviewed([]);
    try {
      if (file.size > 4_000_000) throw new Error('Choose an Excel report under 4 MB.');
      const rows = readSoldReport(new Uint8Array(await file.arrayBuffer()));
      if (!rows.length) throw new Error('This report has no sold quantities.');
      const results = await Promise.all(rows.map(async row => {
        const candidates = items.filter(item => item.sku.trim().toLowerCase() === row.sku.toLowerCase());
        if (candidates.length !== 1) return { ...row, issue: candidates.length ? 'More than one item has this SKU.' : 'SKU missing from inventory.' };
        const item = candidates[0];
        const existing = await readSoldReportMovement(mode, item.id, id);
        if (existing) {
          return existing.kind === 'out' && existing.units === row.units
            ? { ...row, item, recorded: true }
            : { ...row, item, issue: 'A different quantity was already imported for this date.' };
        }
        return { ...row, item, ...((item.lorryQuantity ?? 0) < row.units && { issue: 'Sold quantity exceeds the lorry balance.' }) };
      }));
      setReviewed(results);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not read this report.');
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (busy || hasIssues || !pending.length) return;
    setBusy(true);
    setMessage('');
    let saved = 0;
    let current: ReviewedRow | undefined;
    try {
      for (const row of pending) {
        current = row;
        await saveStockMovement(mode, row.item!, id, {
          kind: 'out', loose: row.units, packs: 0, boxes: 0, note: 'Sold stock · ' + date + ' · Day Stock Movement Report',
        });
        saved++;
        setReviewed(old => old.map(line => line.sku === row.sku ? { ...line, recorded: true } : line));
      }
      notify('Sold quantities recorded on the lorry.');
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : 'The stock update failed.';
      setMessage(`${saved} of ${pending.length} rows saved in this attempt. ${current?.sku ?? ''} · ${detail} Review the report again to retry.`);
      setReviewed([]);
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="Import sold stock" onClose={() => { if (!busy) onClose(); }}>
    <div className="modal-body">
      <p className="field-help">Upload the Lakmee Day Stock Movement Report. Pshycowork matches Product SKU and deducts Sold Qty from the lorry.</p>
      <form onSubmit={event => { event.preventDefault(); void preview(); }}>
        <Field label="Sales date"><input required type="date" value={date} max={businessDate()} disabled={busy} onChange={event => {
          setDate(event.target.value); setReviewed([]); setMessage('');
        }}/></Field>
        <Field label="Day Stock Movement Report (.xlsx)"><input required type="file" accept=".xlsx" disabled={busy} onChange={event => {
          setFile(event.target.files?.[0]); setReviewed([]); setMessage('');
        }}/></Field>
        <button className="button secondary" disabled={!file || busy}><FileSpreadsheet size={16}/>Review sold quantities</button>
      </form>
      {reviewed.length > 0 && <>
        <p className="field-help" role="status">{pending.length ? `${pending.reduce((total, row) => total + row.units, 0).toLocaleString()} units ready to deduct.` : !hasIssues ? 'These sold quantities are already recorded.' : 'Review the issues listed below.'}</p>
        <ul className="stock-history sold-report-rows">
          {reviewed.map(row => <li key={row.sku}>
            <div><strong>{row.item?.name ?? row.sku}</strong><p>{row.sku}</p>{row.issue && <p className="error-text">{row.issue}</p>}</div>
            <div><strong>{row.units.toLocaleString()} sold</strong><p>{row.recorded ? 'Recorded' : row.item && !row.issue
              ? `${((items.find(item => item.id === row.item?.id)?.lorryQuantity ?? 0) - row.units).toLocaleString()} remaining` : ''}</p></div>
          </li>)}
        </ul>
      </>}
      {message && <p role="alert" className="error-text">{message}</p>}
    </div>
    <div className="modal-footer">
      {!busy && reviewed.length > 0 && !hasIssues && !pending.length
        ? <button className="button primary" onClick={onClose}>Done</button>
        : <button className="button primary" onClick={() => void apply()} disabled={busy || hasIssues || !pending.length}>{busy ? 'Working…' : 'Deduct sold stock'}</button>}
    </div>
  </Modal>;
}
