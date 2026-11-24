import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Settings, Job, Client } from './types';
import { defaultSettings, seedData } from './seed';

interface Data { settings: Settings; clients: Client[]; jobs: Job[] }
const KEY = 'divine-stone:v2'; // v2: jobs carry DSC Quoting drawings

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d: Data = JSON.parse(raw);
      // Swap the old placeholder vendor names for the real ones (custom names are kept).
      if (d.settings.vendorA.name === 'Vendor A (per slab)') d.settings.vendorA.name = 'Slab Cutters';
      const oldA = d.settings.vendorA as unknown as Record<string, unknown>; // pre-price-sheet rates
      if (oldA.templateTransfer === undefined) d.settings.vendorA = { ...defaultSettings().vendorA, name: String(oldA.name) };
      if (d.settings.vendorB.name === 'Vendor B (per sq ft)') d.settings.vendorB.name = 'Granite & Marble Pro (GMP)';
      return d;
    }
  } catch { /* storage unavailable */ }
  return fresh();
}
export function fresh(): Data { const settings = defaultSettings(); return { settings, ...seedData(settings) }; }

interface Store extends Data {
  setSettings: (s: Settings) => void;
  saveJob: (j: Job) => void; deleteJob: (id: string) => void;
  saveClient: (c: Client) => void;
  reset: () => void;
  /** Set when the last save didn't fit in this device's storage (usually slab photos). */
  saveFailed: boolean;
}
const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(load);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); setSaveFailed(false); }
    catch { setSaveFailed(true); } // storage full (photos) or blocked: say so instead of losing work silently
  }, [data]);
  const upsert = <T extends { id: string }>(list: T[], item: T) => list.some(x => x.id === item.id) ? list.map(x => x.id === item.id ? item : x) : [item, ...list];
  const store: Store = {
    ...data,
    setSettings: settings => setData(d => ({ ...d, settings })),
    saveJob: j => setData(d => ({ ...d, jobs: upsert(d.jobs, j) })),
    deleteJob: id => setData(d => ({ ...d, jobs: d.jobs.filter(j => j.id !== id) })),
    saveClient: c => setData(d => ({ ...d, clients: upsert(d.clients, c) })),
    reset: () => setData(fresh()),
    saveFailed,
  };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
