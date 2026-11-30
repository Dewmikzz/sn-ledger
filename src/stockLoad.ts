import type { StockItem, StockMovement, StockMovementInput } from './inventory';

export const loadGroupSize = 4;
export type LoadLine = { item: StockItem; input: StockMovementInput };
export type LoadedLine = { itemId: string; name: string; sku: string; movement: StockMovement };
export type LoadReceipt = { id: string; startedAt: string; lines: LoadedLine[] };
export type LoadJob = LoadReceipt & { pending: LoadLine[] };

export function loadedLine(item: StockItem, movement: StockMovement): LoadedLine {
  if (movement.kind !== 'load') throw new Error('A saved stock movement did not match this load.');
  return { itemId: item.id, name: item.name, sku: item.sku, movement };
}

export function loadSize(line: LoadedLine) {
  const { boxes, packs, loose } = line.movement;
  return [
    boxes ? `${boxes} ${boxes === 1 ? 'box' : 'boxes'}` : '',
    packs ? `${packs} ${packs === 1 ? 'pack' : 'packs'}` : '',
    loose ? `${loose} loose` : '',
  ].filter(Boolean).join(' · ');
}
