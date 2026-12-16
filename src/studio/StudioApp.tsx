// Countertop studio: the drawing tool (Draw, Layout) and the 3D view, on their own.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DscSave } from './dsc/bridge';
import { Frame } from './Frame';
import { Render3D } from './render3d/Render3D';
import type { SceneInput } from './render3d/scene';
import { STONE_TYPES, THICKNESSES, type Stone } from './types';

type Tab = 'draw' | 'layout' | '3d';
interface Saved { id: string; dsc: DscSave | null; stone: Stone }
const TABS: { v: Tab; label: string }[] = [{ v: 'draw', label: 'Draw' }, { v: 'layout', label: 'Layout' }, { v: '3d', label: '3D' }];
const fresh = (stone: Stone = { type: 'Quartz', mm: 30 }): Saved => ({ id: 'd' + Date.now().toString(36), dsc: null, stone });

// Saved in IndexedDB: slab photos are too big for localStorage. Each viewer keeps their own.
const DB = 'countertop-studio', STORE = 'kv', KEY = 'drawing';
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function load(): Promise<Saved | null> {
  try {
    const db = await open();
    return await new Promise(ok => { const q = db.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => ok((q.result as Saved) ?? null); q.onerror = () => ok(null); });
  } catch { return null; }
}
async function store(v: Saved) {
  try { const db = await open(); db.transaction(STORE, 'readwrite').objectStore(STORE).put(v, KEY); } catch { /* storage off: still works this visit */ }
}

export default function StudioApp() {
  const [s, setS] = useState<Saved | null>(null);
  const [tab, setTab] = useState<Tab>('draw');
  const [menu, setMenu] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => { load().then(v => setS(v && v.id ? v : fresh())); }, []);
  const timer = useRef<number>();
  const save = useCallback((n: Saved) => { setS(n); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => store(n), 300); }, []);
  if (!s) return <div className="h-full bg-canvas" />;
  const onDraw = (dsc: DscSave) => setS(cur => { const n = { ...cur!, dsc }; window.clearTimeout(timer.current); timer.current = window.setTimeout(() => store(n), 300); return n; });
  const layout = ((s.dsc?.state as { layout?: SceneInput['layout'] } | null)?.layout) ?? null;
  const sel = 'h-11 rounded-lg border border-line bg-white px-2 text-[14px] text-ink';

  return (
    <div className="flex h-full flex-col bg-canvas text-ink">
      <header className="relative z-20 flex min-h-[56px] items-center gap-2 border-b border-line bg-white px-2 py-1.5 sm:px-3"
        style={{ paddingLeft: 'max(8px, env(safe-area-inset-left, 0px))', paddingRight: 'max(8px, env(safe-area-inset-right, 0px))' }}>
        <nav className="flex rounded-xl bg-slate-100 p-1" aria-label="Views">
          {TABS.map(t => (
            <button key={t.v} type="button" id={`tab-${t.v}`} aria-pressed={tab === t.v} onClick={() => { setTab(t.v); setMenu(false); }}
              className={`h-11 min-w-[56px] rounded-lg px-3 text-[14px] font-semibold sm:px-5 ${tab === t.v ? 'bg-white text-mint-700 shadow-sm' : 'text-slate-500'}`}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            <select id="stone-type" aria-label="Stone" value={s.stone.type} onChange={e => save({ ...s, stone: { ...s.stone, type: e.target.value } })} className={sel}>
              {STONE_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
            <select id="stone-mm" aria-label="Thickness" value={s.stone.mm} onChange={e => save({ ...s, stone: { ...s.stone, mm: +e.target.value } })} className={sel}>
              {THICKNESSES.map(t => <option key={t.mm} value={t.mm}>{t.label}</option>)}
            </select>
          </div>
          <button type="button" id="more" aria-label="More" onClick={() => { setMenu(m => !m); setSure(false); }}
            className="grid h-11 w-11 place-items-center rounded-xl text-slate-600 active:bg-slate-100">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
          </button>
        </div>
        {menu && (
          <>
            <div className="fixed inset-0 z-10" onPointerDown={() => setMenu(false)} />
            <div id="menu" className="absolute right-2 top-full z-20 mt-1 w-[260px] max-w-[calc(100vw-16px)] space-y-2 rounded-2xl border border-line bg-white p-3 shadow-lg">
              <div className="grid grid-cols-2 gap-2 sm:hidden">
                <select aria-label="Stone" value={s.stone.type} onChange={e => save({ ...s, stone: { ...s.stone, type: e.target.value } })} className={sel}>
                  {STONE_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
                <select aria-label="Thickness" value={s.stone.mm} onChange={e => save({ ...s, stone: { ...s.stone, mm: +e.target.value } })} className={sel}>
                  {THICKNESSES.map(t => <option key={t.mm} value={t.mm}>{t.label}</option>)}
                </select>
              </div>
              <button type="button" id="new-drawing" onClick={() => { if (sure) { save(fresh(s.stone)); setMenu(false); setTab('draw'); } else setSure(true); }}
                className={`h-11 w-full rounded-lg border text-[14px] font-medium ${sure ? 'border-red-500 bg-red-50 text-red-700' : 'border-line text-slate-700'}`}>
                {sure ? 'Clear the drawing?' : 'New drawing'}
              </button>
            </div>
          </>
        )}
      </header>
      <main className="relative min-h-0 flex-1">
        {tab === '3d'
          ? <Render3D data={s.dsc?.render3d} layout={layout} stoneType={s.stone.type} mm={s.stone.mm} />
          : <Frame key={s.id} id={s.id} state={s.dsc?.state ?? null} view={tab === 'layout' ? 'layout' : 'draw'} stone={s.stone} onSave={onDraw} />}
      </main>
    </div>
  );
}
