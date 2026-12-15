import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { BRAND } from './brand';
import { Settings, Job, Client, VendorB, FINISHED_EDGES } from './types';
import { defaultSettings, defaultVendorB, seedData } from './seed';
import { useCloud, CloudState } from './cloud/useCloud';

interface Data { settings: Settings; clients: Client[]; jobs: Job[] }
const KEY = BRAND.storeKey; // v2: jobs carry DSC Quoting drawings

/** Old saves: swap placeholder vendor names / pre-price-sheet rates for the current ones. */
function upgrade(d: Data): Data {
  if (d.settings.vendorA.name === 'Vendor A (per slab)') d.settings.vendorA.name = 'Slab Cutters';
  const oldA = d.settings.vendorA as unknown as Record<string, unknown>; // pre-price-sheet rates
  if (oldA.templateTransfer === undefined) d.settings.vendorA = { ...defaultSettings().vendorA, name: String(oldA.name) };
  if (d.settings.vendorB.name === 'Vendor B (per sq ft)') d.settings.vendorB.name = 'Granite & Marble Pro (GMP)';
  // GMP's contractor price list replaced the old two-rate sheet.
  if (!(d.settings.vendorB as Partial<VendorB>).fabSqft) d.settings.vendorB = defaultVendorB(d.settings.vendorB.name);
  // New edge profiles: rates start at $0 (not known yet).
  FINISHED_EDGES.forEach(e => { d.settings.vendorA.edgeLF[e] ??= 0; });
  // The GMP edition has no Slab Cutters: any job set to them goes to GMP (fabricate + install).
  if (!BRAND.slabCutters) d.jobs = d.jobs.map(j => j.pricing.vendor === 'A' ? { ...j, pricing: { ...j.pricing, vendor: 'B', fabOnly: false } } : j);
  // ...and without independent installers, GMP always installs.
  if (!BRAND.installer) d.jobs = d.jobs.map(j => j.pricing.fabOnly ? { ...j, pricing: { ...j.pricing, fabOnly: false } } : j);
  // The GMP edition sells at its own price list: no markup on GMP's work.
  if (BRAND.listPrices) d.jobs = d.jobs.map(j => j.pricing.markups.fabrication.value === 0 ? j : { ...j, pricing: { ...j.pricing, markups: { ...j.pricing.markups, fabrication: { mode: 'pct', value: 0 } } } });
  return d;
}
function loadLocal(): Data | null {
  try { const raw = localStorage.getItem(KEY); if (raw) return upgrade(JSON.parse(raw)); } catch { /* storage unavailable */ }
  return null;
}

// Saved in IndexedDB: localStorage holds only ~5 MB, and a few slab photos (about 1.5 MB per slab)
// filled it, so layouts with photos stopped saving. IndexedDB holds hundreds of MB.
const DB = BRAND.dbName, STORE = 'kv';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbGet(): Promise<Data | null> {
  const d = await db();
  return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => res((q.result as Data) || null); q.onerror = () => rej(q.error); });
}
async function idbSet(v: Data): Promise<void> {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, KEY); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });
}

export function fresh(): Data { const settings = defaultSettings(); return upgrade({ settings, ...seedData(settings) }); }

interface Store extends Data {
  setSettings: (s: Settings) => void;
  saveJob: (j: Job) => void; deleteJob: (id: string) => void;
  saveClient: (c: Client) => void; deleteClient: (id: string) => void;
  reset: () => void;
  /** Set when the last save didn't fit in this device's storage (usually slab photos). */
  saveFailed: boolean;
  /** Cloud sync: sign-in and status. */
  cloud: CloudState;
}
const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const timer = useRef<number>();
  useEffect(() => {
    // first run on this storage: bring over what localStorage had, then free that space
    idbGet().then(d => setData(d ? upgrade(d) : loadLocal() || fresh()))
      .catch(() => setData(loadLocal() || fresh()));   // no IndexedDB (rare): the old way
    try { navigator.storage?.persist?.(); } catch { /* ask the browser not to clear it */ }
  }, []);
  const latest = useRef<Data | null>(null);
  useEffect(() => {
    // leaving the app (home button, switching apps): write right away, don't wait for the timer
    const flush = () => { if (latest.current && timer.current) { window.clearTimeout(timer.current); timer.current = undefined; idbSet(latest.current).catch(() => {}); } };
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', flush); };
  }, []);
  useEffect(() => {
    if (!data) return;
    latest.current = data;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      idbSet(data).then(() => { setSaveFailed(false); try { localStorage.removeItem(KEY); } catch { /* */ } })
        .catch(() => {
          try { localStorage.setItem(KEY, JSON.stringify(data)); setSaveFailed(false); }
          catch { setSaveFailed(true); } // storage full or blocked: say so instead of losing work silently
        });
    }, 300);
  }, [data]);
  const cloud = useCloud(data, setData);
  if (!data) return null;   // a blink while the saved jobs load
  const upsert = <T extends { id: string }>(list: T[], item: T) => list.some(x => x.id === item.id) ? list.map(x => x.id === item.id ? item : x) : [item, ...list];
  const store: Store = {
    ...data,
    setSettings: settings => setData(d => d && ({ ...d, settings })),
    saveJob: j => setData(d => d && ({ ...d, jobs: upsert(d.jobs, j) })),
    deleteJob: id => setData(d => d && ({ ...d, jobs: d.jobs.filter(j => j.id !== id) })),
    saveClient: c => setData(d => d && ({ ...d, clients: upsert(d.clients, c) })),
    deleteClient: id => setData(d => d && ({ ...d, clients: d.clients.filter(c => c.id !== id) })),
    reset: () => setData(fresh()),
    saveFailed, cloud,
  };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
