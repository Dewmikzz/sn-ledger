import { zipSync } from 'fflate';
import { download } from './download';
import { createThermalPng, type ThermalReceipt } from './thermalPng';

const rowsPerPart = 65;

export async function downloadThermalReport(receipt: ThermalReceipt, base: string) {
  const parts = Math.max(1, Math.ceil(receipt.rows.length / rowsPerPart));
  const render = (index: number) => createThermalPng({
    ...receipt,
    scope: parts === 1 ? receipt.scope : `${receipt.scope} · ${index + 1}/${parts}`,
    rows: receipt.rows.slice(index * rowsPerPart, (index + 1) * rowsPerPart),
  });
  if (parts === 1) {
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
