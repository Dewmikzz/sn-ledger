import { zipSync } from 'fflate';
import { download } from './download';
import { createThermalPng, type ThermalReceipt } from './thermalPng';

const rowsPerPart = 65;
const mm80InPoints = 80 * 72 / 25.4;
export type ThermalExportFormat = 'pdf' | 'png';

export async function downloadThermalReport(receipt: ThermalReceipt, base: string, format: ThermalExportFormat) {
  const parts = Math.max(1, Math.ceil(receipt.rows.length / rowsPerPart));
  const render = (index: number) => createThermalPng({
    ...receipt,
    scope: parts === 1 ? receipt.scope : `${receipt.scope} · ${index + 1}/${parts}`,
    rows: receipt.rows.slice(index * rowsPerPart, (index + 1) * rowsPerPart),
  });
  if (format === 'pdf') {
    const { PDFDocument, PrintScaling } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    pdf.setTitle(receipt.title + ' · ' + receipt.date);
    pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
    for (let index = 0; index < parts; index++) {
      const image = await pdf.embedPng(await (await render(index)).arrayBuffer());
      const height = mm80InPoints * image.height / image.width;
      const page = pdf.addPage([mm80InPoints, height]);
      page.drawImage(image, { x: 0, y: 0, width: mm80InPoints, height });
    }
    download(new Blob([Uint8Array.from(await pdf.save())], { type: 'application/pdf' }), base + '.pdf');
  } else if (parts === 1) {
    download(await render(0), base + '.png');
  } else {
    const images: Record<string, Uint8Array<ArrayBuffer>> = {};
    for (let index = 0; index < parts; index++) {
      images[`${base}-${index + 1}.png`] = new Uint8Array(await (await render(index)).arrayBuffer());
    }
    const zip = Uint8Array.from(zipSync(images, { level: 0 }));
    download(new Blob([zip], { type: 'application/zip' }), base + '.zip');
  }
}
