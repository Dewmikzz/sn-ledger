import { useRef, useState } from 'react';
import { ChevronLeft, FileText, Plus, Search, Truck, X } from 'lucide-react';
import { newId } from './domain';
import { agencyId, firebaseProjectId } from './firebase';
import { Field } from './forms';
import { MAX_STOCK, stockMovement, stockNumber, stockUnits, type StockItem, type StockMovementInput } from './inventory';
import { LorryLoadReceipt } from './LorryLoadReceipt';
import { LorryLoadReports } from './LorryLoadReports';
import { loadGroupSize, type LoadJob, type LoadLine, type LoadReceipt } from './stockLoad';
import { findSavedStockLoads, saveStockLoadGroup } from './stockStore';
import type { LedgerMode } from './store';
import { StockVariance, type StockVariances } from './stockVariance';

type Counts = Pick<StockMovementInput, 'boxes' | 'packs' | 'loose'>;
type Draft = Record<string, Record<keyof Counts, string>>;
const blank = { boxes: '', packs: '', loose: '' };
const timestamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' });

function stored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T ?? fallback; }
  catch { return fallback; }
}

function loadInput(id: string, counts: Draft[string]): StockMovementInput {
  return {
    kind: 'load',
    boxes: stockNumber(counts.boxes, 'boxes'),
    packs: stockNumber(counts.packs, 'packs'),
    loose: stockNumber(counts.loose, 'loose units'),
    note: 'Lorry load ' + id.slice(0, 8).toUpperCase(),
  };
}

export function LorryLoad({ items, variances, mode, online, onBack }: { items: StockItem[]; variances: StockVariances; mode: LedgerMode; online: boolean; onBack: () => void }) {
  const prefix = `si-ledger:lorry-load:${firebaseProjectId}:${agencyId}:${mode}`;
  const jobKey = prefix + ':active';
  const receiptKey = prefix + ':receipts';
  const [job, setJob] = useState(() => stored<LoadJob | null>(jobKey, null));
  const [receipts, setReceipts] = useState(() => stored<LoadReceipt[]>(receiptKey, []));
  const [reportsOpen, setReportsOpen] = useState(false);
  const [receipt, setReceipt] = useState<LoadReceipt | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inProgress = useRef(false);
  const writable = mode === 'demo' || online;
  const byId = new Map(items.map(item => [item.id, item]));
  const selected = Object.entries(draft);
  const needle = search.trim().toLowerCase();
  const matching = items.filter(item => item.quantity > 0 && !draft[item.id] && `${item.name} ${item.sku}`.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name));
  const candidates = matching.slice(0, 8);

  function keep(job: LoadJob) {
    localStorage.setItem(jobKey, JSON.stringify(job));
    setJob(job);
  }

  function finish(current: LoadJob) {
    if (current.lines.length) {
      const saved = { id: current.id, startedAt: current.startedAt, lines: current.lines };
      const recent = [saved, ...stored<LoadReceipt[]>(receiptKey, []).filter(entry => entry.id !== saved.id)].slice(0, 12);
      localStorage.setItem(receiptKey, JSON.stringify(recent));
      setReceipts(recent);
      setReceipt(saved);
    }
    localStorage.removeItem(jobKey);
    setJob(null);
    setDraft({});
  }

  async function run(complete: (current: LoadJob) => Promise<void>, newJob?: LoadJob) {
    if (inProgress.current) return;
    setError('');
    inProgress.current = true;
    setBusy(true);
    try {
      const proceed = async () => {
        const saved = stored<LoadJob | null>(jobKey, null);
        if (saved && newJob) {
          setJob(saved);
          throw new Error('An unfinished load was found on this device. Open it before starting another.');
        }
        const current = saved ?? newJob;
        if (!current) {
          setJob(null);
          setReceipts(stored<LoadReceipt[]>(receiptKey, []));
          return;
        }
        await complete(current);
      };
      if (navigator.locks) await navigator.locks.request(jobKey, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('This load is being updated in another tab.');
        await proceed();
      });
      else await proceed();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save this load.');
    } finally {
      inProgress.current = false;
      setBusy(false);
    }
  }

  async function save(current: LoadJob) {
    keep(current);
    while (current.pending.length > 0) {
      const saved = await saveStockLoadGroup(mode, current.id, current.pending.slice(0, loadGroupSize));
      current = { ...current, pending: current.pending.slice(loadGroupSize), lines: [...current.lines, ...saved] };
      keep(current);
    }
    finish(current);
  }

  function start() {
    if (!writable || !selected.length) return;
    setError('');
    const id = newId();
    let pending: LoadLine[];
    try {
      pending = selected.map(([itemId, counts]) => {
        const item = byId.get(itemId);
        if (!item) throw new Error('A selected item is unavailable. Remove it and try again.');
        try {
          const input = loadInput(id, counts);
          stockMovement(id, item, input);
          return { item, input };
        } catch (problem) {
          throw new Error(item.name + ': ' + (problem instanceof Error ? problem.message : 'Check quantity.'));
        }
      });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Check the quantities.');
      return;
    }
    void run(save, { id, startedAt: new Date().toISOString(), pending, lines: [] });
  }

  function finishSaved() {
    void run(async current => {
      const alsoSaved = await findSavedStockLoads(mode, current.id, current.pending);
      finish({ ...current, lines: [...current.lines, ...alsoSaved] });
    });
  }

  return <div className="lorry-load">
    <div className="lorry-load-heading">
      <div><h2>Load lorry</h2><p>Move stock from Warehouse to Lorry.</p></div>
      <div className="lorry-load-tools">
        <button type="button" className="button secondary" disabled={busy} onClick={() => setReportsOpen(true)}><FileText size={17}/>Load reports</button>
        <button type="button" className="button secondary" onClick={onBack} data-ledger-back="1" disabled={busy}><ChevronLeft size={17}/>Inventory</button>
      </div>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    {job ? <section className="panel lorry-load-pending">
      <h3>{busy ? 'Saving load…' : 'Unfinished load'}</h3>
      <p role="status">{job.lines.length} saved · {job.pending.length} waiting</p>
      {!busy && <>
        <p>Retry to continue. Ending the load keeps the items already saved and clears the rest.</p>
        <div className="stock-actions">
          <button type="button" className="button primary" disabled={!writable} onClick={() => void run(save)}>Retry load</button>
          <button type="button" className="button secondary" disabled={!writable} onClick={finishSaved}>End load</button>
        </div>
      </>}
    </section> : <div className="lorry-load-grid">
      <section className="panel lorry-load-picker">
        <h3>Warehouse items</h3>
        <label className="search-box"><Search size={17}/><input placeholder="Search name or SKU" aria-label="Search load items" value={search} onChange={event => setSearch(event.target.value)}/></label>
        {!candidates.length && <p>No available items match your search.</p>}
        {matching.length > candidates.length && <p className="field-help">Showing {candidates.length} of {matching.length}. Search to find more items.</p>}
        <ul className="stock-history">{candidates.map(item => <li key={item.id}>
          <div><strong>{item.name}</strong><p>{item.sku && item.sku + ' · '}{item.quantity.toLocaleString()} available</p><StockVariance sku={item.sku} variances={variances}/></div>
          <button type="button" className="icon-button" aria-label={'Add ' + item.name} onClick={() => setDraft(current => ({ ...current, [item.id]: blank }))}><Plus size={18}/></button>
        </li>)}</ul>
      </section>
      <section className="panel lorry-load-selection">
        <h3>Selected items <span className="count-chip">{selected.length}</span></h3>
        {!selected.length && <p>Choose items and enter the quantity to load.</p>}
        {selected.map(([id, counts]) => {
          const item = byId.get(id);
          const fields: { key: keyof Counts; label: string }[] = [{ key: 'loose', label: 'Loose units' }];
          if (item?.unitsPerBox) fields.unshift({ key: 'boxes', label: `Boxes (${item.unitsPerBox} units each)` });
          if (item?.unitsPerPack) fields.unshift({ key: 'packs', label: `Packs (${item.unitsPerPack} units each)` });
          let equivalent: number | undefined;
          if (item) {
            try { equivalent = stockUnits(item, loadInput('', counts)); }
            catch { /* The form reports invalid quantities before saving. */ }
          }
          return <div className="lorry-load-row" key={id}>
            <header><div><strong>{item?.name ?? 'Unavailable item'}</strong><p>{item?.quantity.toLocaleString() ?? '0'} available</p>{item && <StockVariance sku={item.sku} variances={variances}/>}</div>
              <button type="button" className="icon-button" aria-label={'Remove ' + (item?.name ?? 'item')} onClick={() => setDraft(current => {
                const next = { ...current }; delete next[id]; return next;
              })}><X size={17}/></button>
            </header>
            <div className="field-grid">{fields.map(field => <Field key={field.key} label={field.label}>
              <input type="number" min="0" max={MAX_STOCK} inputMode="numeric" step="1" placeholder="0" value={counts[field.key]}
                onChange={event => setDraft(current => ({ ...current, [id]: { ...current[id], [field.key]: event.target.value } }))}/>
            </Field>)}</div>
            {equivalent !== undefined && equivalent > 0 && <p className="field-help">{equivalent.toLocaleString()} units to load</p>}
          </div>;
        })}
        <button type="button" className="button primary" disabled={!writable || !selected.length || busy} onClick={start}><Truck size={17}/>Load all selected items</button>
      </section>
    </div>}
    {receipts.length > 0 && <section className="panel lorry-load-recent">
      <h3>Recent receipts on this device</h3>
      <ul className="stock-history">{receipts.map(saved => <li key={saved.id}>
        <div><strong>{timestamp.format(new Date(saved.startedAt))}</strong><p>{saved.lines.length} items · {saved.id.slice(0, 8).toUpperCase()}</p></div>
        <button type="button" className="button secondary" onClick={() => setReceipt(saved)}>View receipt</button>
      </li>)}</ul>
    </section>}
    {reportsOpen && <LorryLoadReports mode={mode} onClose={() => setReportsOpen(false)}/>}
    {receipt && <LorryLoadReceipt key={receipt.id} receipt={receipt} costs={new Map(items.map(item => [item.id, item.costPrice]))} onClose={() => setReceipt(null)}/>}
  </div>;
}
