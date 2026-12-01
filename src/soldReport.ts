import { strFromU8, unzipSync } from 'fflate';
import { MAX_STOCK } from './inventory';

export type SoldReportRow = { sku: string; units: number };

export function readSoldReport(bytes: Uint8Array): SoldReportRow[] {
  if (bytes.length > 4_000_000) throw new Error('Choose an Excel report under 4 MB.');
  const sheetPath = 'xl/worksheets/sheet1.xml';
  const stringsPath = 'xl/sharedStrings.xml';
  const zip = unzipSync(bytes, { filter: entry =>
    entry.originalSize <= 4_000_000 && [sheetPath, stringsPath].includes(entry.name),
  });
  if (!zip[sheetPath]) throw new Error('Choose a Lakmee Day Stock Movement Report in .xlsx format.');
  const parser = new DOMParser();
  const readXml = (path: string) => {
    const document = parser.parseFromString(strFromU8(zip[path]), 'application/xml');
    if (document.querySelector('parsererror')) throw new Error('The Excel report could not be read.');
    return document;
  };
  const strings = zip[stringsPath] ? Array.from(readXml(stringsPath).querySelectorAll('si'), node => node.textContent ?? '') : [];
  const rows = Array.from(readXml(sheetPath).querySelectorAll('sheetData > row'), row => new Map(
    Array.from(row.querySelectorAll('c'), cell => {
      const type = cell.getAttribute('t');
      const column = cell.getAttribute('r')?.replace(/[0-9]/g, '') ?? '';
      const value = cell.querySelector('v')?.textContent ?? '';
      return [column, type === 's' ? strings[Number(value)] ?? '' :
        type === 'inlineStr' ? cell.querySelector('is')?.textContent ?? '' : value] as const;
    }),
  ));
  const headerLine = rows.findIndex(row => Array.from(row.values()).some(value => value.trim().toUpperCase() === 'SOLD QTY'));
  const header = rows[headerLine];
  const skuColumn = header && [...header].find(([, value]) => value.trim().toUpperCase() === 'PRODUCT SKU')?.[0];
  const soldColumn = header && [...header].find(([, value]) => value.trim().toUpperCase() === 'SOLD QTY')?.[0];
  if (!skuColumn || !soldColumn) throw new Error('The report needs PRODUCT SKU and SOLD QTY columns.');

  const sold = new Map<string, SoldReportRow>();
  for (const row of rows.slice(headerLine + 1)) {
    const sku = row.get(skuColumn)?.trim();
    const quantity = row.get(soldColumn)?.trim();
    if (!sku || !quantity) continue;
    const units = Number(quantity);
    if (!Number.isSafeInteger(units) || units < 0 || units > MAX_STOCK) throw new Error(`Invalid sold quantity for ${sku}.`);
    if (!units) continue;
    const key = sku.toLowerCase();
    const total = units + (sold.get(key)?.units ?? 0);
    if (total > MAX_STOCK) throw new Error(`Sold quantity is too large for ${sku}.`);
    sold.set(key, { sku, units: total });
  }
  return Array.from(sold.values());
}
