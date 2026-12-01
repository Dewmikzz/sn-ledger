import { PagedList } from './PagedList';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardCheck, Package, Pencil, Plus, Search, Truck, Warehouse } from 'lucide-react';
import { money, newId } from './domain';
import { ActionForm, Field, Modal } from './forms';
import { MAX_PACKAGE_SIZE, MAX_STOCK, stockDetails, stockMovementLabels, stockNumber, stockUnits, type StockItem, type StockMovement, type StockMovementKind } from './inventory';
import { saveStockItem, saveStockMovement, watchStock, watchStockAudit, watchStockHistory, type StockAuditReport } from './stockStore';
import { StockAudit } from './StockAudit';
import { LorryLoad } from './LorryLoad';
import { StockVariance, stockVariances, type StockVariances } from './stockVariance';
import type { LedgerMode } from './store';

import { SoldStockReport } from './SoldStockReport';

type StockView = { type: 'details'; id: string } | { type: 'edit'; item?: StockItem } | { type: 'movement'; item: StockItem; kind: StockMovementKind } | { type: 'audit' } | { type: 'sold' };
const price = (value: number | null) => value === null ? '—' : money(value);

function labelPackaging(item: StockItem) {
  return [item.unitsPerPack ? `${item.unitsPerPack} units/pack` : '', item.unitsPerBox ? `${item.unitsPerBox} units/box` : ''].filter(Boolean).join(' · ');
}

function EditItem({ mode, item, onClose, onSave }: { mode: LedgerMode; item?: StockItem; onClose: () => void; onSave: (id: string) => void }) {
  const [id] = useState(() => item?.id ?? newId());
  return <Modal backDepth={item ? 2 : 1} title={item ? 'Edit item' : 'Add stock item'} onClose={onClose}>
    <ActionForm label={item ? 'Save item' : 'Add item'} action={async form => {
      await saveStockItem(mode, id, stockDetails(form), item?.revision);
      onSave(id);
    }}>
      <div className="field-grid">
        <Field label="Item name"><input name="name" defaultValue={item?.name} maxLength={120} required /></Field>
        <Field label="Item code / SKU (optional)"><input name="sku" defaultValue={item?.sku} maxLength={60} /></Field>
        <Field label="Units per pack (optional)"><input name="unitsPerPack" type="number" min="1" max={MAX_PACKAGE_SIZE} step="1" defaultValue={item?.unitsPerPack || undefined} /></Field>
        <Field label="Units per box (optional)"><input name="unitsPerBox" type="number" min="1" max={MAX_PACKAGE_SIZE} step="1" defaultValue={item?.unitsPerBox || undefined} /></Field>
        <Field label="Stock cost per unit (Rs.)"><input name="costPrice" inputMode="decimal" defaultValue={item?.costPrice != null ? (item.costPrice / 100).toFixed(2) : undefined} /></Field>
        <Field label="Selling price per unit (Rs.)"><input name="sellingPrice" inputMode="decimal" defaultValue={item?.sellingPrice != null ? (item.sellingPrice / 100).toFixed(2) : undefined} /></Field>
      </div>
      <p className="field-help">Use the number of individual units inside each pack or box. Both prices are for one individual unit.</p>
    </ActionForm>
  </Modal>;
}

function MovementForm({ mode, item, kind, onClose, onSave }: { mode: LedgerMode; item: StockItem; kind: StockMovementKind; onClose: () => void; onSave: () => void }) {
  const [id] = useState(newId);
  const [counts, setCounts] = useState({ loose: '', packs: '', boxes: '' });
  const fields = [
    { name: 'loose', label: 'Loose units' },
    ...(item.unitsPerPack ? [{ name: 'packs', label: `Packs (${item.unitsPerPack} units each)` }] : []),
    ...(item.unitsPerBox ? [{ name: 'boxes', label: `Boxes (${item.unitsPerBox} units each)` }] : []),
  ] as { name: keyof typeof counts; label: string }[];
  let preview = '—';
  try {
    if (Object.values(counts).some(value => value !== '')) {
      const units = stockUnits(item, { loose: stockNumber(counts.loose, 'loose units'), packs: stockNumber(counts.packs, 'packs'), boxes: stockNumber(counts.boxes, 'boxes') });
      preview = `${units.toLocaleString()} units`;
    }
  } catch { /* Validation is shown on submission. */ }
  const lorry = item.lorryQuantity ?? 0;
  const directions: Record<StockMovementKind, string> = {
    in: 'Receive stock into the warehouse.',
    out: `Deduct sold or delivered stock from the lorry. Available: ${lorry.toLocaleString()} units.`,
    count: 'Enter the total physical count in the warehouse.',
    load: `Move stock from Warehouse to Lorry. Warehouse available: ${item.quantity.toLocaleString()} units.`,
    return: `Move unsold stock from Lorry back to Warehouse. Lorry available: ${lorry.toLocaleString()} units.`,
  };
  return <Modal backDepth={2} title={stockMovementLabels[kind]} subtitle={item.name} onClose={onClose}>
    <ActionForm label={`Save ${stockMovementLabels[kind].toLowerCase()}`} action={async form => {
      if (!Object.values(counts).some(value => value !== '')) throw new Error('Enter the quantity. For a stock count of zero, enter 0.');
      await saveStockMovement(mode, item, id, {
        kind,
        loose: stockNumber(form.get('loose'), 'loose units'),
        packs: stockNumber(form.get('packs'), 'packs'),
        boxes: stockNumber(form.get('boxes'), 'boxes'),
        note: String(form.get('note') ?? '').trim(),
      });
      onSave();
    }}>
      <p className="field-help">{directions[kind]} Enter unopened packs or boxes and loose units in separate fields.</p>
      <div className="field-grid">{fields.map(field => <Field key={field.name} label={field.label}>
        <input name={field.name} type="number" min="0" max={MAX_STOCK} step="1" placeholder="0" value={counts[field.name]} onChange={event => setCounts({ ...counts, [field.name]: event.target.value })} />
      </Field>)}</div>
      <div className="stock-conversion"><span>Equivalent quantity</span><strong>{preview}</strong></div>
      <Field label="Note (optional)"><textarea name="note" maxLength={300} rows={2} /></Field>
    </ActionForm>
  </Modal>;
}

function ItemDetails({ item, mode, variances, writable, onMove, onEdit, onClose }: { item: StockItem; mode: LedgerMode; variances: StockVariances; writable: boolean; onMove: (kind: StockMovementKind) => void; onEdit: () => void; onClose: () => void }) {
  const [history, setHistory] = useState<(StockMovement & { recordedAt: string })[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => watchStockHistory(mode, item.id, setHistory, problem => setError(problem.message)), [mode, item.id]);
  return <Modal title={item.name} subtitle={[item.sku, labelPackaging(item)].filter(Boolean).join(' · ')} onClose={onClose} wide>
    <div className="modal-body">
      <div className="stock-detail-metrics">
        <div><span>Warehouse</span><strong>{item.quantity.toLocaleString()} units</strong><StockVariance sku={item.sku} variances={variances}/></div>
        <div><span>Lorry</span><strong>{(item.lorryQuantity ?? 0).toLocaleString()} units</strong></div>
        <div><span>Stock cost / unit</span><strong>{price(item.costPrice)}</strong></div>
        <div><span>Selling price / unit</span><strong>{price(item.sellingPrice)}</strong></div>
      </div>
      <div className="stock-actions">
        <button type="button" className="button primary" disabled={!writable} onClick={() => onMove('load')}><Truck size={16}/>Load lorry</button>
        <button type="button" className="button secondary" disabled={!writable} onClick={() => onMove('in')}><ArrowDownToLine size={16}/>Receive at warehouse</button>
        <button type="button" className="button secondary" disabled={!writable} onClick={() => onMove('return')}><Warehouse size={16}/>Return to warehouse</button>
        <button type="button" className="button secondary" disabled={!writable} onClick={() => onMove('out')}><ArrowUpFromLine size={16}/>Record sold stock</button>
        <button type="button" className="button ghost" disabled={!writable} onClick={() => onMove('count')}><ClipboardCheck size={16}/>Warehouse count</button>
        <button type="button" className="button ghost" disabled={!writable} onClick={onEdit}><Pencil size={16}/>Edit item</button>
      </div>
      <h3>Recent stock movements</h3>
      {error ? <p role="alert" className="error-text">{error}</p> : history === null ? <p className="muted">Loading movements…</p> : history.length ? <ul className="stock-history">
        {history.map(move => <li key={move.id}>
          <div><strong>{move.kind === 'out' && move.lorryAfter == null ? 'Stock out' : stockMovementLabels[move.kind]}</strong><p>{move.recordedAt ? new Date(move.recordedAt).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : ''}{move.note && ` · ${move.note}`}</p>
          <p>{[move.boxes && `${move.boxes} ${move.boxes === 1 ? 'box' : 'boxes'}`, move.packs && `${move.packs} ${move.packs === 1 ? 'pack' : 'packs'}`, move.loose && `${move.loose} loose`].filter(Boolean).join(' · ')}</p></div>
          <div><strong>{move.units.toLocaleString()} units</strong><p>Warehouse {move.after.toLocaleString()}{move.lorryAfter != null && ` · Lorry ${move.lorryAfter.toLocaleString()}`}</p></div>
        </li>)}
      </ul> : <p className="muted">No movements recorded yet.</p>}
    </div>
  </Modal>;
}

export function Stock({ mode, online, notify }: { mode: LedgerMode; online: boolean; notify: (message: string) => void }) {
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [audit, setAudit] = useState<StockAuditReport | null>(null);
  const variances = useMemo(() => stockVariances(audit), [audit]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [loadingLorry, setLoadingLorry] = useState(false);
  const [view, setView] = useState<StockView | null>(null);
  const writable = mode === 'demo' || online;
  useEffect(() => watchStock(mode, data => { setItems(data); setError(''); }, problem => setError(problem.message)), [mode]);
  useEffect(() => watchStockAudit(mode, setAudit, () => setAudit(null)), [mode]);
  const all = items ?? [];
  const query = search.trim().toLowerCase();
  const filtered = all.filter(item => `${item.name} ${item.sku}`.toLowerCase().includes(query)).sort((a, b) => a.name.localeCompare(b.name));
  const selected = all.find(item => item.id === (view?.type === 'details' ? view.id : undefined));
  if (loadingLorry) return <LorryLoad items={all} variances={variances} mode={mode} online={online} onBack={() => setLoadingLorry(false)}/>;
  function showDetails(id: string) { setView({ type: 'details', id }); }
  return <>
    {!writable && <p className="notice amber">Reconnect to view current inventory and record stock changes.</p>}
    <div className="stock-summary">
      <div className="dashboard-kpi dashboard-kpi-sales"><span><span className="dashboard-icon"><Boxes size={17}/></span>Stock items</span><strong>{items ? all.length.toLocaleString() : '—'}</strong></div>
      <div className="dashboard-kpi"><span><span className="dashboard-icon"><Warehouse size={17}/></span>Warehouse units</span><strong>{items ? all.reduce((sum, item) => sum + item.quantity, 0).toLocaleString() : '—'}</strong></div>
      <div className="dashboard-kpi"><span><span className="dashboard-icon"><Truck size={17}/></span>Lorry units</span><strong>{items ? all.reduce((sum, item) => sum + (item.lorryQuantity ?? 0), 0).toLocaleString() : '—'}</strong></div>
    </div>
    <section className="panel stock-list">
      <div className="stock-toolbar">
        <label className="search-box"><Search size={17}/><input aria-label="Search stock" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name or SKU" /></label>
        <button type="button" className="button secondary" onClick={() => setLoadingLorry(true)}><Truck size={17}/>Load lorry</button>
        <button type="button" className="button secondary" disabled={!writable || items === null} onClick={() => setView({ type: 'sold' })}><ArrowUpFromLine size={17}/>Import sold stock</button>
        <button type="button" className="button secondary" onClick={() => setView({ type: 'audit' })}><ClipboardCheck size={17}/>Warehouse audit</button>
        <button type="button" className="button primary" disabled={!writable} onClick={() => setView({ type: 'edit' })}><Plus size={17}/>Add item</button>
      </div>
      {error ? <p role="alert" className="stock-empty error-text">{error}</p> : items === null ? <p role="status" className="stock-empty">Loading inventory…</p> : filtered.length ? <PagedList key={query} label="inventory" items={filtered}>{visible=><div className="stock-table">
        <div className="stock-table-heading"><span>Item</span><span>Warehouse</span><span>Lorry</span></div>
        {visible.map(item => <button key={item.id} type="button" className="stock-item-row" onClick={() => showDetails(item.id)}>
          <span><strong>{item.name}</strong><small>{[item.sku, labelPackaging(item)].filter(Boolean).join(' · ')}</small></span>
          <span><small className="stock-mobile-label">Warehouse</small><strong>{item.quantity.toLocaleString()} units</strong><StockVariance sku={item.sku} variances={variances}/></span>
          <span><small className="stock-mobile-label">Lorry</small><strong>{(item.lorryQuantity ?? 0).toLocaleString()} units</strong></span>
        </button>)}
      </div>}</PagedList> : <div className="stock-empty"><Package size={25}/><h3>{all.length ? 'No matching items' : 'No stock items yet'}</h3><p>{all.length ? 'Try another item name or SKU.' : 'Add an item to set its prices and pack or box quantities.'}</p></div>}
    </section>
    {view?.type === 'sold' && <SoldStockReport items={all} mode={mode} onClose={() => setView(null)} notify={notify}/>}
    {view?.type === 'audit' && <StockAudit mode={mode} onClose={() => setView(null)}/>}
    {view?.type === 'edit' && <EditItem mode={mode} item={view.item} onClose={() => view.item ? showDetails(view.item.id) : setView(null)} onSave={id => { showDetails(id); notify('Item saved.'); }}/>}
    {view?.type === 'movement' && <MovementForm mode={mode} item={view.item} kind={view.kind} onClose={() => showDetails(view.item.id)} onSave={() => { showDetails(view.item.id); notify('Stock updated.'); }}/>}
    {selected && <ItemDetails key={selected.id} item={selected} variances={variances} mode={mode} writable={writable} onClose={() => setView(null)} onEdit={() => setView({ type: 'edit', item: selected })} onMove={kind => setView({ type: 'movement', item: selected, kind })}/>}
  </>;
}
