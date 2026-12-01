import { download } from './download';

const a4 = [210 * 72 / 25.4, 297 * 72 / 25.4] as const;
const scale = 300 / 72;
const margin = 36;
type ReportColumn = { label: string; weight: number; align?: 'right' };
type A4Report = {
  title: string;
  period: string;
  summary: string;
  note?: string;
  columns: ReportColumn[];
  rows: string[][][];
};

const tableBottom = a4[1] - 62;
const rowStep = 13;

function wrap(context: CanvasRenderingContext2D, value: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (context.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (context.measureText(line + character).width > width && line) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function downloadA4Report(report: A4Report, base: string) {
  const { PDFDocument, PrintScaling } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(report.title + ' · ' + report.period);
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(a4[0] * scale);
  canvas.height = Math.round(a4[1] * scale);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('PDF export is unavailable in this browser.');
  context.scale(canvas.width / a4[0], canvas.height / a4[1]);
  context.textBaseline = 'top';

  const totalWeight = report.columns.reduce((sum, column) => sum + column.weight, 0);
  const columnWidths = report.columns.map(column => (a4[0] - 2 * margin) * column.weight / totalWeight);
  const columnStarts = columnWidths.map((_, index) => margin + columnWidths.slice(0, index).reduce((sum, width) => sum + width, 0));
  const tableTop = report.note ? 166 : 146;
  const rowFont = '10px Arial, sans-serif';
  const pages: { cells: string[][]; height: number }[][] = [[]];
  let available = tableBottom - tableTop;
  context.font = rowFont;
  for (const row of report.rows) {
    const cells = row.map((parts, index) => parts.flatMap(part => wrap(context, part, columnWidths[index] - 16)));
    const height = Math.max(1, ...cells.map(lines => lines.length)) * rowStep + 12;
    if (height > available && pages[pages.length - 1].length) {
      pages.push([]);
      available = tableBottom - tableTop;
    }
    pages[pages.length - 1].push({ cells, height });
    available -= height;
  }

  for (let index = 0; index < pages.length; index++) {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, a4[0], a4[1]);
    context.textAlign = 'left';
    context.fillStyle = '#214b86';
    context.font = 'bold 11px Arial, sans-serif';
    context.fillText('PSHYCOWORK', margin, 37);
    context.fillStyle = '#172339';
    context.font = 'bold 24px Arial, sans-serif';
    context.fillText(report.title, margin, 55);
    context.font = '11px Arial, sans-serif';
    context.fillText(report.period, margin, 89);
    context.fillText(report.summary, margin, 106);
    if (report.note) {
      context.font = '9px Arial, sans-serif';
      wrap(context, report.note, a4[0] - margin * 2).slice(0, 2).forEach((line, index) => context.fillText(line, margin, 122 + index * 11));
    }

    context.fillStyle = '#214b86';
    context.fillRect(margin, tableTop - 21, a4[0] - margin * 2, 21);
    context.font = 'bold 10px Arial, sans-serif';
    context.fillStyle = '#fff';
    report.columns.forEach(({ label, align }, column) => {
      context.textAlign = align ?? 'left';
      const x = columnStarts[column] + (align === 'right' ? columnWidths[column] - 8 : 8);
      context.fillText(label, x, tableTop - 15);
    });

    let y = tableTop;
    context.font = rowFont;
    pages[index].forEach(({ cells, height }, rowIndex) => {
      if (rowIndex % 2 === 0) {
        context.fillStyle = '#eef3f9';
        context.fillRect(margin, y, a4[0] - margin * 2, height);
      }
      context.fillStyle = '#172339';
      cells.forEach((lines, column) => {
        const align = report.columns[column].align;
        context.textAlign = align ?? 'left';
        const x = columnStarts[column] + (align === 'right' ? columnWidths[column] - 8 : 8);
        lines.forEach((line, lineIndex) => context.fillText(line, x, y + 6 + lineIndex * rowStep));
      });
      y += height;
    });

    context.fillStyle = '#576780';
    context.font = '9px Arial, sans-serif';
    context.textAlign = 'right';
    context.fillText(`Page ${index + 1} of ${pages.length}`, a4[0] - margin, a4[1] - 40);
    const image = await pdf.embedPng(canvas.toDataURL('image/png'));
    const page = pdf.addPage([...a4]);
    page.drawImage(image, { x: 0, y: 0, width: a4[0], height: a4[1] });
  }
  download(new Blob([Uint8Array.from(await pdf.save())], { type: 'application/pdf' }), base + '.pdf');
}
