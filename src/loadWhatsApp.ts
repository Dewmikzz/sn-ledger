import type { LoadedLine } from './stockLoad';

export function loadWhatsAppMessage(lines: LoadedLine[]) {
  const products = new Map<string, { name: string; units: number }>();
  for (const line of lines) {
    const entry = products.get(line.itemId);
    if (entry) entry.units += line.movement.units;
    else products.set(line.itemId, { name: line.name.replace(/\s+/g, ' ').trim(), units: line.movement.units });
  }
  return Array.from(products.values(), ({ name, units }) =>
    `${name} — ${units.toLocaleString('en-LK')} ${units === 1 ? 'unit' : 'units'}`
  ).join('\n');
}
