import type { LoadedLine } from './stockLoad';

const integerFormat = new Intl.NumberFormat('en-LK');
const weightFormat = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 3 });

function unitWeightMg(name: string) {
  if (/\d+\s*[×x*]\s*\d+|\b(?:kg|g)\s*[×x*]\s*\d+|\b(?:card|free)\b/i.test(name)) return null;
  const masses = [...name.matchAll(/(?<![\p{L}\p{N}.])(\d+(?:\.\d+)?)\s*(kg|g)\b/giu)];
  if (masses.length !== 1) return null;
  const [, number, unit] = masses[0];
  const mg = Math.round(Number(number) * (unit.toLowerCase() === 'kg' ? 1_000_000 : 1_000));
  return Number.isSafeInteger(mg) && mg > 0 ? BigInt(mg) : null;
}

function formatValue(minor: bigint) {
  return `Rs. ${integerFormat.format(minor / 100n)}.${String(minor % 100n).padStart(2, '0')}`;
}

export function loadWhatsAppMessage(lines: LoadedLine[], costs?: ReadonlyMap<string, number | null>) {
  const products = new Map<string, { name: string; units: number; cost: number | null }>();
  for (const line of lines) {
    const entry = products.get(line.itemId);
    if (entry) entry.units += line.movement.units;
    else products.set(line.itemId, {
      name: line.name.replace(/\s+/g, ' ').trim(),
      units: line.movement.units,
      cost: costs?.get(line.itemId) ?? line.costPrice ?? null,
    });
  }

  let totalValue = 0n;
  let totalWeight = 0n;
  let missingPrices = 0;
  let missingWeights = 0;
  const rows = Array.from(products.values(), ({ name, units, cost }) => {
    const mass = unitWeightMg(name);
    if (mass === null) missingWeights++;
    else totalWeight += mass * BigInt(units);
    if (cost === null) missingPrices++;
    else totalValue += BigInt(cost) * BigInt(units);
    return `📦 ${name} — *${integerFormat.format(units)} ${units === 1 ? 'unit' : 'units'}*`;
  });

  const value = missingPrices === rows.length ? 'Unavailable' : formatValue(totalValue);
  const weight = missingWeights === rows.length ? 'Unavailable' : `${weightFormat.format(Number(totalWeight) / 1_000_000)} kg`;
  const uncovered = (count: number, detail: string) => count ? ` · ${count} ${count === 1 ? 'product' : 'products'} ${detail}` : '';

  return [
    '🚚 *Lorry / Loaded Stock*',
    '',
    ...rows,
    '',
    `💰 *Total value: ${value}* (stock cost${uncovered(missingPrices, 'without a cost')})`,
    `⚖️ *Total weight: ${weight}* (estimated net product weight${uncovered(missingWeights, 'without a clear weight')})`,
  ].join('\n');
}
