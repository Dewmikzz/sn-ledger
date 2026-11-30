import { download } from './download';
import type { ThermalReceipt } from './thermalPng';

const a4 = [210 * 72 / 25.4, 297 * 72 / 25.4] as const;
const scale = 300 / 72;
const margin = 36;
const columnWidths = [215, 120, 125, a4[0] - 2 * margin - 460];
const columnStarts = columnWidths.map((_, index) => margin + columnWidths.slice(0, index).reduce((sum, width) => sum + width, 0));
const labels = ['Product / SKU', 'Packaging', 'Time / reference', 'Units'];
const tableTop = 146;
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

export async function downloadA4LoadReport(report: ThermalReceipt, base: string) {
  const { PDFDocument, PrintScaling } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(report.title + ' · ' + report.date);
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(a4[0] * scale);
  canvas.height = Math.round(a4[1] * scale);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('PDF export is unavailable in this browser.');
  context.scale(canvas.width / a4[0], canvas.height / a4[1]);
  context.textBaseline = 'top';

  const rowFont = '10px Arial, sans-serif';
  const pages: { cells: string[][]; height: number }[][] = [[]];
  let available = tableBottom - tableTop;
  context.font = rowFont;
  for (const row of report.rows) {
    const cells = [
      [...wrap(context, row.name, columnWidths[0] - 18), ...wrap(context, row.sku, columnWidths[0] - 18)],
      wrap(context, row.counts, columnWidths[1] - 16),
      wrap(context, row.result, columnWidths[2] - 16),
      wrap(context, row.amount.replace(/ loaded$/, ''), columnWidths[3] - 16),
    ];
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
    context.fillText('SI LEDGER', margin, 37);
    context.fillStyle = '#172339';
    context.font = 'bold 24px Arial, sans-serif';
    context.fillText(report.title, margin, 55);
    context.font = '11px Arial, sans-serif';
    context.fillText(report.date + ' · ' + report.scope, margin, 89);
    context.fillText(report.counts, margin, 106);

    context.fillStyle = '#214b86';
    context.fillRect(margin, tableTop - 21, a4[0] - margin * 2, 21);
    context.font = 'bold 10px Arial, sans-serif';
    context.fillStyle = '#fff';
    labels.forEach((label, column) => {
      context.textAlign = column === 3 ? 'right' : 'left';
      context.fillText(label, column === 3 ? a4[0] - margin - 8 : columnStarts[column] + 8, tableTop - 15);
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
        context.textAlign = column === 3 ? 'right' : 'left';
        const x = column === 3 ? a4[0] - margin - 8 : columnStarts[column] + 8;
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
