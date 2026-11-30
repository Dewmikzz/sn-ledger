import type { StockAuditReport, StockAuditRow } from './stockStore';

export type StockVariances = ReadonlyMap<string, number>;

export function auditDifference(row: StockAuditRow) {
  return row.counted === null ? null : row.counted - row.expected;
}

export function stockVariances(audit: StockAuditReport | null): StockVariances {
  const changes = new Map<string, number>();
  for (const row of audit?.rows ?? []) {
    const change = auditDifference(row);
    if (row.sku && change) changes.set(row.sku.trim().toLowerCase(), change);
  }
  return changes;
}

export function StockVariance({ variances, sku }: { variances: StockVariances; sku: string }) {
  const change = variances.get(sku.trim().toLowerCase());
  if (!change) return null;
  const extra = change > 0;
  return <span className={`stock-variance ${extra ? 'stock-variance-extra' : 'stock-variance-missing'}`}>
    <span>Last audit</span> {extra ? 'Extra' : 'Missing'} {Math.abs(change).toLocaleString()} {Math.abs(change) === 1 ? 'unit' : 'units'}
  </span>;
}
