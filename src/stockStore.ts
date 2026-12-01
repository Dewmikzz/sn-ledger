import { collection, doc, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { agencyId, firebaseAuth, firestore } from './firebase';
import { newStockItem, stockMovement, validStockDetails, type StockDetails, type StockItem, type StockMovement, type StockMovementInput } from './inventory';
import type { LedgerMode } from './store';
import { loadedLine, loadDateBounds, loadGroupSize, type DatedLoadLine, type LoadLine, type LoadedLine } from './stockLoad';

export type StockAuditRow = { sku: string; name: string; expected: number; counted: number | null; cost: number };
export type StockAuditReport = { date: string; rows: StockAuditRow[] };

export function watchStockAudit(mode: LedgerMode, onData: (report: StockAuditReport | null) => void, onError: (error: Error) => void) {
  if (mode === 'demo' || !firestore) {
    onData(null);
    return () => {};
  }
  const audits = collection(firestore, 'agencies', agencyId, 'stockAudits');
  return onSnapshot(query(audits, orderBy('createdAt', 'desc'), limit(1)), { includeMetadataChanges: true }, snapshot => {
    if (!snapshot.metadata.fromCache || !snapshot.empty) onData(snapshot.docs[0]?.data() as StockAuditReport | undefined ?? null);
  }, onError);
}

type StockActivity = StockMovement & { recordedAt: string };
type DemoStock = { items: StockItem[]; history: Record<string, StockActivity[]> };
const demoKey = 'si-ledger:demo-stock:v1';
const demoChange = 'si-ledger-demo-stock-change';
const historyLimit = 30;

function readDemo(): DemoStock {
  const saved = localStorage.getItem(demoKey);
  return saved ? JSON.parse(saved) as DemoStock : { items: [], history: {} };
}

function saveDemo(data: DemoStock): void {
  localStorage.setItem(demoKey, JSON.stringify(data));
  window.dispatchEvent(new Event(demoChange));
}

function watchDemo<T>(select: (data: DemoStock) => T, onData: (data: T) => void, onError: (error: Error) => void) {
  const refresh = () => {
    try { onData(select(readDemo())); }
    catch { onError(new Error('Could not open demo inventory on this device.')); }
  };
  const onStorage = (event: StorageEvent) => { if (event.key === demoKey) refresh(); };
  refresh();
  window.addEventListener(demoChange, refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(demoChange, refresh);
    window.removeEventListener('storage', onStorage);
  };
}

function stockCollection() {
  if (!firestore) throw new Error('Live inventory requires Firebase.');
  return collection(firestore, 'agencies', agencyId, 'stockItems');
}

function requireOnlineStock() {
  const authUid = firebaseAuth?.currentUser?.uid;
  if (!firestore || !authUid) throw new Error('Sign in to the live workspace to change stock.');
  if (!navigator.onLine) throw new Error('Reconnect to update inventory.');
  return { db: firestore, authUid };
}

export function watchStock(mode: LedgerMode, onData: (items: StockItem[]) => void, onError: (error: Error) => void) {
  if (mode === 'demo') return watchDemo(data => data.items, onData, onError);
  return onSnapshot(stockCollection(), { includeMetadataChanges: true }, snapshot => {
    if (!snapshot.metadata.fromCache || !snapshot.empty) onData(snapshot.docs.map(entry => entry.data() as StockItem));
  }, onError);
}

export function watchStockHistory(mode: LedgerMode, itemId: string, onData: (history: StockActivity[]) => void, onError: (error: Error) => void) {
  if (mode === 'demo') return watchDemo(data => (data.history[itemId] ?? []).slice(0, historyLimit), onData, onError);
  const movements = collection(doc(stockCollection(), itemId), 'movements');
  return onSnapshot(query(movements, orderBy('createdAt', 'desc'), limit(historyLimit)), snapshot => onData(snapshot.docs.map(entry => {
    const { createdAt, ...movement } = entry.data() as StockMovement & { createdAt: Timestamp };
    return { ...movement, recordedAt: createdAt?.toDate().toISOString() ?? '' };
  })), onError);
}

function checkItem(current: StockItem | undefined, revision: number): StockItem {
  if (!current) throw new Error('This item is unavailable. Refresh the stock list.');
  if (current.revision !== revision) throw new Error('The item details changed on another device. Reopen the form and try again.');
  return current;
}

export async function saveStockItem(mode: LedgerMode, id: string, details: StockDetails, revision?: number): Promise<void> {
  if (!validStockDetails(details)) throw new Error('Check the item name, prices, and package quantities.');
  if (mode === 'demo') {
    const data = readDemo();
    const current = data.items.find(item => item.id === id);
    const item = revision === undefined
      ? current ?? newStockItem(id, details)
      : { ...checkItem(current, revision), ...details, revision: revision + 1 };
    saveDemo({ ...data, items: [...data.items.filter(entry => entry.id !== id), item] });
    return;
  }
  const { db, authUid } = requireOnlineStock();
  const ref = doc(stockCollection(), id);
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    const audit = { updatedAt: serverTimestamp(), authUid };
    if (revision === undefined) {
      if (!snapshot.exists()) transaction.set(ref, { ...newStockItem(id, details), ...audit });
      return;
    }
    checkItem(snapshot.data() as StockItem | undefined, revision);
    transaction.update(ref, { ...details, revision: revision + 1, ...audit });
  });
}

function prepareMovement(id: string, current: StockItem | undefined, shown: StockItem, input: StockMovementInput) {
  const item = checkItem(current, shown.revision);
  if (input.kind === 'count' && item.quantity !== shown.quantity) throw new Error('Stock changed on another device. Reopen the stock count and check the quantity.');
  return stockMovement(id, item, input);
}

function validateSoldReplay(id: string, existing: StockMovement, input: StockMovementInput) {
  if (id.startsWith('sold-report-') && (existing.kind !== 'out' || existing.units !== input.loose)) {
    throw new Error('A different sold quantity has already been recorded for this report date.');
  }
}

export async function readSoldReportMovement(mode: LedgerMode, itemId: string, id: string): Promise<StockMovement | undefined> {
  if (mode === 'demo') return (readDemo().history[itemId] ?? []).find(move => move.id === id);
  const itemRef = doc(stockCollection(), itemId);
  return (await getDocFromServer(doc(collection(itemRef, 'movements'), id))).data() as StockMovement | undefined;
}

export async function saveStockMovement(mode: LedgerMode, shown: StockItem, id: string, input: StockMovementInput): Promise<void> {
  if (mode === 'demo') {
    const data = readDemo();
    const history = data.history[shown.id] ?? [];
    const existing = history.find(movement => movement.id === id);
    if (existing) { validateSoldReplay(id, existing, input); return; }
    const movement = prepareMovement(id, data.items.find(item => item.id === shown.id), shown, input);
    saveDemo({
      items: data.items.map(item => item.id === shown.id ? { ...item, quantity: movement.after, lorryQuantity: movement.lorryAfter, lastMovementId: id } : item),
      history: { ...data.history, [shown.id]: [{ ...movement, recordedAt: new Date().toISOString() }, ...history] },
    });
    return;
  }
  const { db, authUid } = requireOnlineStock();
  const itemRef = doc(stockCollection(), shown.id);
  const moveRef = doc(collection(itemRef, 'movements'), id);
  await runTransaction(db, async transaction => {
    const [item, existing] = await Promise.all([transaction.get(itemRef), transaction.get(moveRef)]);
    if (existing.exists()) { validateSoldReplay(id, existing.data() as StockMovement, input); return; }
    const movement = prepareMovement(id, item.data() as StockItem | undefined, shown, input);
    transaction.set(moveRef, { ...movement, authUid, createdAt: serverTimestamp() });
    transaction.update(itemRef, { quantity: movement.after, lorryQuantity: movement.lorryAfter, lastMovementId: id, updatedAt: serverTimestamp(), authUid });
  });
}

export async function saveStockLoadGroup(mode: LedgerMode, id: string, lines: LoadLine[]): Promise<LoadedLine[]> {
  if (lines.length === 0 || lines.length > loadGroupSize || new Set(lines.map(line => line.item.id)).size !== lines.length) {
    throw new Error('The load contains an invalid group of items.');
  }
  for (const { input } of lines) if (input.kind !== 'load') throw new Error('Choose items to load onto the lorry.');

  if (mode === 'demo') {
    const data = readDemo();
    const results = lines.map(({ item, input }) => {
      const history = data.history[item.id] ?? [];
      return loadedLine(item, history.find(movement => movement.id === id)
        ?? prepareMovement(id, data.items.find(current => current.id === item.id), item, input));
    });
    const fresh = results.filter(({ itemId }) => !(data.history[itemId] ?? []).some(entry => entry.id === id));
    const movements = new Map(fresh.map(line => [line.itemId, line.movement]));
    const history = { ...data.history };
    for (const { itemId, movement } of fresh) {
      history[itemId] = [{ ...movement, recordedAt: new Date().toISOString() }, ...(history[itemId] ?? [])];
    }
    const items = data.items.map(item => {
      const move = movements.get(item.id);
      return move ? { ...item, quantity: move.after, lorryQuantity: move.lorryAfter, lastMovementId: id } : item;
    });
    if (fresh.length) saveDemo({ items, history });
    return results;
  }

  const { db, authUid } = requireOnlineStock();
  return runTransaction(db, async transaction => {
    const entries = await Promise.all(lines.map(async line => {
      const itemRef = doc(stockCollection(), line.item.id);
      const movementRef = doc(collection(itemRef, 'movements'), id);
      const [current, existing] = await Promise.all([transaction.get(itemRef), transaction.get(movementRef)]);
      return { line, itemRef, movementRef, current, existing };
    }));
    return entries.map(({ line, itemRef, movementRef, current, existing }) => {
      if (existing.exists()) return loadedLine(line.item, existing.data() as StockMovement);
      let movement;
      try {
        movement = prepareMovement(id, current.data() as StockItem | undefined, line.item, line.input);
      } catch (problem) {
        throw new Error(line.item.name + ': ' + (problem instanceof Error ? problem.message : 'Could not load item.'));
      }
      transaction.set(movementRef, { ...movement, authUid, createdAt: serverTimestamp() });
      transaction.update(itemRef, {
        quantity: movement.after, lorryQuantity: movement.lorryAfter, lastMovementId: id, updatedAt: serverTimestamp(), authUid,
      });
      return loadedLine(line.item, movement);
    });
  });
}

export async function findSavedStockLoads(mode: LedgerMode, id: string, lines: LoadLine[]): Promise<LoadedLine[]> {
  const saved = await Promise.all(lines.map(async ({ item }) => {
    if (mode === 'demo') {
      const match = (readDemo().history[item.id] ?? []).find(move => move.id === id);
      return match ? loadedLine(item, match) : null;
    }
    const itemRef = doc(stockCollection(), item.id);
    const match = await getDocFromServer(doc(collection(itemRef, 'movements'), id));
    return match.exists() ? loadedLine(item, match.data() as StockMovement) : null;
  }));
  return saved.filter(line => line !== null);
}

export async function getStockLoadsByDate(mode: LedgerMode, date: string): Promise<DatedLoadLine[]> {
  const bounds = loadDateBounds(date);
  const result: DatedLoadLine[] = [];
  if (mode === 'demo') {
    const { items, history } = readDemo();
    for (const item of items) {
      for (const { recordedAt, ...move } of history[item.id] ?? []) {
        const instant = Date.parse(recordedAt);
        if (move.kind === 'load' && instant >= bounds.start && instant < bounds.end) {
          result.push({ ...loadedLine(item, move), recordedAt });
        }
      }
    }
  } else {
    requireOnlineStock();
    const items = await getDocsFromServer(stockCollection());
    const start = Timestamp.fromMillis(bounds.start);
    const end = Timestamp.fromMillis(bounds.end);
    for (let index = 0; index < items.docs.length; index += 20) {
      const chunks = await Promise.all(items.docs.slice(index, index + 20).map(async item => {
        const history = query(collection(item.ref, 'movements'), where('createdAt', '>=', start), where('createdAt', '<', end));
        const snapshot = await getDocsFromServer(history);
        const data = item.data() as StockItem;
        return snapshot.docs.flatMap(document => {
          const { createdAt, ...move } = document.data() as StockMovement & { createdAt: Timestamp };
          return move.kind === 'load' ? [{ ...loadedLine(data, move), recordedAt: createdAt.toDate().toISOString() }] : [];
        });
      }));
      for (const chunk of chunks) result.push(...chunk);
    }
  }
  return result.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.name.localeCompare(b.name) || a.movement.id.localeCompare(b.movement.id));
}
