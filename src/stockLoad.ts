import type { StockItem, StockMovement, StockMovementInput } from './inventory';

export const loadGroupSize = 4;
export type LoadLine = { item: StockItem; input: StockMovementInput };
export type LoadedLine = { itemId: string; name: string; sku: string; costPrice?: number | null; movement: StockMovement };
export type LoadReceipt = { id: string; startedAt: string; lines: LoadedLine[] };
export type LoadJob = LoadReceipt & { pending: LoadLine[] };

export function loadedLine(item: StockItem, movement: StockMovement): LoadedLine {
  if (movement.kind !== 'load') throw new Error('A saved stock movement did not match this load.');
  return { itemId: item.id, name: item.name, sku: item.sku, costPrice: item.costPrice, movement };
}

export function loadSize(line: LoadedLine) {
  const { boxes, packs, loose } = line.movement;
  return [
    boxes ? `${boxes} ${boxes === 1 ? 'box' : 'boxes'}` : '',
    packs ? `${packs} ${packs === 1 ? 'pack' : 'packs'}` : '',
    loose ? `${loose} loose` : '',
  ].filter(Boolean).join(' · ');
}

export type DatedLoadLine = LoadedLine & { recordedAt: string };

export function loadDateBounds(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Choose a valid load date.');
  const check = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(check) || new Date(check).toISOString().slice(0, 10) !== date) throw new Error('Choose a valid load date.');
  const start = Date.parse(date + 'T00:00:00+05:30');
  return { start, end: start + 86_400_000 };
}
