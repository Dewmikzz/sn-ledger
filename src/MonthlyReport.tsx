import { PagedList } from './PagedList';
import { useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { downloadA4Report } from './a4Report';
import { deriveLedger, money, type LedgerData } from './domain';
import { download } from './download';
import { Field } from './forms';
import { calendarMonth, summarizeSales } from './Insights';

const fields = [
  ['sales', 'Total sales'],
  ['cash', 'Cash collected'],
  ['newCredit', 'New credit'],
  ['cheques', 'Cheques received'],
] as const;

const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const reportDate = (date: string) => dateLabel.format(new Date(date + 'T12:00:00Z'));
const minorAmount = (amount: number) => (amount / 100).toFixed(2);

export function MonthlyReport({ data, initialDate, warning }: { data: LedgerData; initialDate: string; warning: string }) {
  const [month, setMonth] = useState(initialDate.slice(0, 7));
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const report = useMemo(() => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
    const period = calendarMonth(month);
    const figures = summarizeSales(data, period.from, period.to, '', '');
    const chequesByDate = new Map<string, number>();
    for (const cheque of deriveLedger(data).cheques) {
      const date = cheque.receivedDate;
      if (date >= period.from && date <= period.to) chequesByDate.set(date, (chequesByDate.get(date) ?? 0) + cheque.amount);
    }
    const lines = new Map(figures.days.map(([date, totals]) => [date, {
      sales: totals.sales, cash: totals.cash, newCredit: totals.newCredit, cheques: 0,
    }]));
    for (const [date, total] of chequesByDate) {
      const previous = lines.get(date) ?? { sales: 0, cash: 0, newCredit: 0, cheques: 0 };
      lines.set(date, { ...previous, cheques: total });
    }
    return {
      period,
      totals: { ...figures, cheques: [...chequesByDate.values()].reduce((sum, value) => sum + value, 0) },
      lines: [...lines].sort(([a], [b]) => a.localeCompare(b)),
    };
  }, [data, month]);

  const reviewNote = report?.totals.reviewDays ? 'Some daily totals are below the recorded invoices. Those days use invoice figures.' : '';
  const notes = [warning, reviewNote].filter(Boolean);
  const filename = 'pshycowork-monthly-' + month;

  function exportCsv() {
    if (!report) return;
    const rows = [
      ['Monthly sales report', report.period.label],
      ['Currency', 'LKR'],
      ...notes.map(note => ['Note', note]),
      ...fields.map(([key, label]) => [label, minorAmount(report.totals[key])]),
      ['Est. gross profit (7%)', minorAmount(report.totals.profit)],
      [],
      ['Date', ...fields.map(([, label]) => label)],
      ...report.lines.map(([day, amounts]) => [day, ...fields.map(([key]) => minorAmount(amounts[key]))]),
    ];
    const csv = rows.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n');
    download(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), filename + '.csv');
  }

  async function exportPdf() {
    if (!report || exporting) return;
    setExporting(true);
    setError('');
    try {
      await downloadA4Report({
        title: 'Monthly sales report',
        period: report.period.label + ' · All routes · LKR',
        summary: 'Estimated gross profit (7%)  ' + money(report.totals.profit),
        note: notes.join(' '),
        columns: [{ label: 'Date', weight: 75 }, ...fields.map(([, label]) => ({ label, weight: 112, align: 'right' as const }))],
        rows: [
          [['Month total'], ...fields.map(([key]) => [money(report.totals[key])])],
          ...report.lines.map(([day, amounts]) => [[reportDate(day)], ...fields.map(([key]) => [money(amounts[key])])]),
        ],
      }, filename + '-a4');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not export the monthly PDF.');
    } finally {
      setExporting(false);
    }
  }

  return <section className="monthly-report" aria-label="Monthly sales report">
    <div className="monthly-report-tools">
      <Field label="Report month"><input type="month" placeholder="YYYY-MM" value={month} onChange={event => { setMonth(event.target.value); setError(''); }}/></Field>
      <div>
        <button type="button" className="button secondary" disabled={!report} onClick={exportCsv}><Download size={17}/>Export CSV</button>
        <button type="button" className="button primary" disabled={!report || exporting} onClick={() => void exportPdf()}><FileText size={17}/>{exporting ? 'Creating PDF…' : 'Export A4 PDF'}</button>
      </div>
    </div>
    {error && <p className="error-text" role="alert">{error}</p>}
    {report ? <>
      <div className="panel monthly-report-summary"><h2>{report.period.label}</h2><p>All routes · LKR</p>
        <dl>{fields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{money(report.totals[key])}</dd></div>)}
          <div><dt>Est. gross profit (7%)</dt><dd>{money(report.totals.profit)}</dd></div></dl>
      </div>
      {notes.map(note => <p key={note} className="notice neutral">{note}</p>)}
      <div className="panel monthly-report-table">
        <h2>Day-by-day totals</h2>
        {report.lines.length === 0 ? <p>No sales or collections for this month.</p> : <PagedList key={month} label="report" items={report.lines}>{visible=><table>
          <thead><tr><th scope="col">Date</th>{fields.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
          <tbody>{visible.map(([day, amounts]) => <tr key={day}><th scope="row">{reportDate(day)}</th>
            {fields.map(([key, label]) => <td key={key} data-label={label}>{money(amounts[key])}</td>)}</tr>)}</tbody>
        </table>}</PagedList>}
      </div>
    </> : <p>Choose a report month.</p>}
  </section>;
}
