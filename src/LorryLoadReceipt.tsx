import { createPortal } from 'react-dom';
import { useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { zipSync } from 'fflate';
import { createThermalPng } from './thermalPng';
import { download } from './download';
import { Modal } from './forms';
import { printThermalSlip } from './thermalPrint';
import { loadSize, type LoadReceipt } from './stockLoad';

const receiptDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' });
const receiptPageSize = 65;

export function LorryLoadReceipt({ receipt, onClose }: { receipt: LoadReceipt; onClose: () => void }) {
  const source = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const date = receiptDate.format(new Date(receipt.startedAt));
  const reference = receipt.id.slice(0, 8).toUpperCase();
  const units = receipt.lines.reduce((sum, line) => sum + line.movement.units, 0);
  const summary = `${receipt.lines.length} items · ${units.toLocaleString()} units loaded`;
  const rows = receipt.lines.map(line => ({
    name: line.name,
    sku: line.sku,
    counts: loadSize(line),
    result: `Warehouse ${line.movement.after.toLocaleString()} · Lorry ${(line.movement.lorryAfter ?? 0).toLocaleString()}`,
    amount: `${line.movement.units.toLocaleString()} loaded`,
  }));

  async function exportImage() {
    setError('');
    setExporting(true);
    try {
      const base = `lorry-load-${reference}-80mm`;
      const pageCount = Math.ceil(rows.length / receiptPageSize);
      const makeImage = (page: number) => createThermalPng({
        title: 'Warehouse to Lorry', date, scope: pageCount === 1 ? 'Loaded items' : `Loaded items · ${page + 1}/${pageCount}`,
        counts: summary, totals: [{ label: 'Load ' + reference, detail: '', amount: '' }],
        rows: rows.slice(page * receiptPageSize, (page + 1) * receiptPageSize),
      });
      if (pageCount === 1) {
        download(await makeImage(0), base + '.png');
        return;
      }
      const parts: Record<string, Uint8Array<ArrayBuffer>> = {};
      for (let page = 0; page < pageCount; page++) {
        const part = await makeImage(page);
        parts[`${base}-${page + 1}.png`] = new Uint8Array(await part.arrayBuffer());
      }
      download(new Blob([Uint8Array.from(zipSync(parts, { level: 0 }))], { type: 'application/zip' }), base + '.zip');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not export this load.');
    } finally {
      setExporting(false);
    }
  }

  return <Modal title="Lorry load receipt" subtitle={date} onClose={onClose} wide>
    <div className="modal-body">
      <div className="stock-conversion"><span>Load {reference}</span><strong>{summary}</strong></div>
      <ul className="stock-history audit-rows">{rows.map((row, index) => <li key={receipt.lines[index].itemId}>
        <div><strong>{row.name}</strong><p>{[row.sku, row.counts].filter(Boolean).join(' · ')}</p><p>{row.result}</p></div><strong>{row.amount}</strong>
      </li>)}</ul>
    </div>
    <div className="modal-footer audit-actions">
      {error && <p role="alert" className="error-text">{error}</p>}
      <button type="button" className="button secondary" disabled={exporting} onClick={() => void exportImage()}><Download size={17}/>{exporting ? 'Creating PNG…' : 'Export 80 mm PNG'}</button>
      <button type="button" className="button primary" onClick={() => printThermalSlip(source.current)}><Printer size={17}/>Print 80 mm</button>
    </div>
    {createPortal(<div ref={source} className="thermal-print-source" aria-hidden="true">
      <article className="thermal-slip thermal-80 audit-slip">
        <header><strong>SI Ledger</strong><div>Warehouse to Lorry</div><div>{date}</div></header>
        <dl><div><dt>Load {reference}</dt></div></dl>
        <p>{summary}</p>
        <ul>{rows.map((row, index) => <li key={receipt.lines[index].itemId}>
          <strong>{row.name}</strong><div>{[row.sku, row.counts].filter(Boolean).join(' · ')}</div>
          <div className="audit-slip-result"><span>{row.result}</span><strong>{row.amount}</strong></div>
        </li>)}</ul>
      </article>
    </div>, document.body)}
  </Modal>;
}
