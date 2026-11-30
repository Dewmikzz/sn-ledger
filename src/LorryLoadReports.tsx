import { CopyLoadMessage } from './CopyLoadMessage';
import { loadWhatsAppMessage } from './loadWhatsApp';
import { useState, type FormEvent } from 'react';
import { Download, FileText } from 'lucide-react';
import { businessDate } from './domain';
import { Field, Modal } from './forms';
import { loadSize, type DatedLoadLine } from './stockLoad';
import { getStockLoadsByDate } from './stockStore';
import type { LedgerMode } from './store';
import { downloadA4Report } from './a4Report';
import { downloadThermalReport } from './thermalReportExport';

type ExportFormat = 'pdf' | 'png';

const displayDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Asia/Colombo' });
const displayTime = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: 'Asia/Colombo' });

export function LorryLoadReports({ mode, onClose }: { mode: LedgerMode; onClose: () => void }) {
  const [date, setDate] = useState(businessDate);
  const [report, setReport] = useState<{ date: string; lines: DatedLoadLine[] } | null>(null);
  const [pending, setPending] = useState<'search' | ExportFormat | null>(null);
  const [error, setError] = useState('');
  const lines = report?.lines ?? [];
  const units = lines.reduce((sum, line) => sum + line.movement.units, 0);
  const loadCount = new Set(lines.map(line => line.movement.id)).size;
  const summary = `${loadCount.toLocaleString()} ${loadCount === 1 ? 'load' : 'loads'} · ${units.toLocaleString()} units loaded`;
  const rows = lines.map(line => ({
    name: line.name,
    sku: line.sku,
    counts: loadSize(line),
    result: `${displayTime.format(new Date(line.recordedAt))} · Load ${line.movement.id.slice(0, 8).toUpperCase()}`,
    amount: `${line.movement.units.toLocaleString()} loaded`,
  }));

  async function showReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending('search');
    setError('');
    setReport(null);
    try {
      setReport({ date, lines: await getStockLoadsByDate(mode, date) });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not get lorry loads for this date.');
    } finally {
      setPending(null);
    }
  }

  async function exportReport(format: ExportFormat) {
    if (!report || !lines.length || pending) return;
    setPending(format);
    setError('');
    try {
      const content = {
        title: 'Lorry load report',
        date: displayDate.format(new Date(report.date + 'T12:00:00+05:30')),
        scope: 'Warehouse to Lorry',
        counts: summary,
        totals: [],
        rows,
      };
      const filename = 'lorry-load-report-' + report.date;
      if (format === 'pdf') await downloadA4Report({
        title: content.title, period: content.date + ' · ' + content.scope, summary: content.counts,
        columns: [
          { label: 'Product / SKU', weight: 215 },
          { label: 'Packaging', weight: 120 },
          { label: 'Time / reference', weight: 125 },
          { label: 'Units', weight: 63, align: 'right' },
        ],
        rows: rows.map(row => [[row.name, row.sku], [row.counts], [row.result], [row.amount.replace(/ loaded$/, '')]]),
      }, filename + '-a4');
      else await downloadThermalReport(content, filename + '-80mm');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not export the load report.');
    } finally {
      setPending(null);
    }
  }

  return <Modal title="Lorry load reports" onClose={onClose} wide>
    <div className="modal-body">
      <form className="load-report-filter" onSubmit={event => void showReport(event)}>
        <Field label="Load date"><input type="date" value={date} required disabled={!!pending} onChange={event => { setDate(event.target.value); setReport(null); setError(''); }}/></Field>
        <button className="button secondary" type="submit" disabled={!!pending}>{pending === 'search' ? 'Finding loads…' : 'Show loads'}</button>
      </form>
      {error && <p role="alert" className="error-text">{error}</p>}
      {report && (lines.length === 0 ? <p role="status">No loads were saved on this date.</p> : <>
        <div className="stock-conversion"><span>{displayDate.format(new Date(report.date + 'T12:00:00+05:30'))}</span><strong>{summary}</strong></div>
        <ul className="stock-history audit-rows">{rows.map((row, index) => <li key={lines[index].itemId + ':' + lines[index].movement.id}>
          <div><strong>{row.name}</strong><p>{[row.sku, row.counts].filter(Boolean).join(' · ')}</p><p>{row.result}</p></div><strong>{row.amount}</strong>
        </li>)}</ul>
      </>)}
    </div>
    {report && lines.length > 0 && <div className="modal-footer audit-actions">
      <CopyLoadMessage key={report.date} value={loadWhatsAppMessage(lines)}/>
      <button type="button" className="button secondary" disabled={!!pending} onClick={() => void exportReport('png')}><Download size={17}/>{pending === 'png' ? 'Creating PNG…' : 'Export 80 mm PNG'}</button>
      <button type="button" className="button primary" disabled={!!pending} onClick={() => void exportReport('pdf')}><FileText size={17}/>{pending === 'pdf' ? 'Creating PDF…' : 'Export A4 PDF'}</button>
    </div>}
  </Modal>;
}
