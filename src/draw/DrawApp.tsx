// Draw/Layout tool: one canvas, one short bottom bar, and a panel for the piece you tap.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EDGE_LABELS, FINISHED_EDGES, type EdgeProfile } from '../types';
import { CUTOUTS, CUTOUT_KINDS, Drawing, EDGE_TYPES, EdgeType, Pt, ROLE_COLOR, emptyDrawing, parseDrawing } from './model';
import { chord, fmtLength, parseLength, unionBox, worldBox } from './geometry';
import { deletePiece, findPiece, updatePiece } from './ops';
import { takeoff } from './outputs';
import { setEdgeLength } from './geometry';
import { Canvas } from './Canvas';
import { Panel } from './Panel';
import { Chip, IconBtn, SizeField, useAutoFocus } from './fields';
import { IBumps, ICheck, ICurves, IDraw, IEdges, IFit, IMore, IRedo, IUndo } from './icons';

export type Mode = 'draw' | 'edges' | 'curves' | 'bumps';
export interface Sel { piece: string | null; cutout?: string | null; corner?: number | null }
export interface View { s: number; ox: number; oy: number }
export interface Tools {
  edge: EdgeType | 'backsplash' | 'waterfall'; splashH: number; fallH: number;
  curve: 'corner' | 'arch'; radius: number; archH: number; archDir: 'out' | 'in';
  bumpDir: 'out' | 'in'; bumpLen: number; bumpDepth: number;
  /** Counter depth for drawing runs. */
  depth: number;
}

const KEY = 'draw-layout-tool:v1';
const load = (): Drawing => { try { const s = localStorage.getItem(KEY); return s ? parseDrawing(JSON.parse(s)) : emptyDrawing(); } catch { return emptyDrawing(); } };
const loadTools = (): Tools => {
  const def: Tools = { edge: 'finished', splashH: 4, fallH: 35, curve: 'corner', radius: 2, archH: 6, archDir: 'out', bumpDir: 'out', bumpLen: 24, bumpDepth: 6, depth: 25.5 };
  try { return { ...def, ...JSON.parse(localStorage.getItem(KEY + ':tools') || '{}') }; } catch { return def; }
};
const MODES: { v: Mode; label: string; icon: JSX.Element }[] = [
  { v: 'draw', label: 'Draw', icon: <IDraw /> }, { v: 'edges', label: 'Edges', icon: <IEdges /> },
  { v: 'curves', label: 'Curves', icon: <ICurves /> }, { v: 'bumps', label: 'Bumps', icon: <IBumps /> },
];
const PROFILES = FINISHED_EDGES.filter(e => e !== 'mitered');

function useWide() {
  const q = '(min-width: 640px) and (min-height: 501px)';
  const [w, setW] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q), f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return w;
}

export default function DrawApp() {
  const [h, setH] = useState(() => ({ past: [] as Drawing[], now: load(), future: [] as Drawing[] }));
  const d = h.now;
  const [mode, setMode] = useState<Mode>('draw');
  const [sel, setSel] = useState<Sel>({ piece: null });
  const [tools, setToolsState] = useState<Tools>(loadTools);
  const [view, setView] = useState<View>({ s: 3, ox: 40, oy: 80 });
  const [sizeEdit, setSizeEdit] = useState<{ id: string; i: number; at: Pt } | null>(null);
  const [menu, setMenu] = useState(false);
  const area = useRef({ w: 0, h: 0 });
  const fitted = useRef(false);
  const wide = useWide();

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage off: still works */ } }, [d]);
  const setTools = (patch: Partial<Tools>) => setToolsState(t => { const n = { ...t, ...patch }; try { localStorage.setItem(KEY + ':tools', JSON.stringify(n)); } catch { /* ignore */ } return n; });

  const live = useCallback((n: Drawing) => setH(x => ({ ...x, now: n })), []);
  const commit = useCallback((n: Drawing, base?: Drawing) => setH(x => (n === (base ?? x.now) ? x : { past: [...x.past.slice(-99), base ?? x.now], now: n, future: [] })), []);
  const undo = () => setH(x => (x.past.length ? { past: x.past.slice(0, -1), now: x.past[x.past.length - 1], future: [x.now, ...x.future] } : x));
  const redo = () => setH(x => (x.future.length ? { past: [...x.past, x.now], now: x.future[0], future: x.future.slice(1) } : x));

  // Keep the selection valid through undo / delete.
  useEffect(() => {
    const p = findPiece(d, sel.piece);
    if (sel.piece && !p) setSel({ piece: null });
    else if (p && sel.cutout && !p.cutouts.some(c => c.id === sel.cutout)) setSel({ piece: p.id });
  }, [d, sel]);

  const fit = useCallback((dr: Drawing = d) => {
    const { w, h: hh } = area.current, b = unionBox(dr.pieces.map(worldBox));
    if (!w || !hh) return;
    if (!b) { setView({ s: Math.min(6, Math.max(1.5, w / 200)), ox: w * 0.1, oy: hh * 0.25 }); return; }
    const pad = 56, s = Math.min(8, Math.max(0.5, Math.min((w - pad * 2) / Math.max(b.maxX - b.minX, 1), (hh - pad * 2) / Math.max(b.maxY - b.minY, 1))));
    setView({ s, ox: w / 2 - (b.minX + b.maxX) / 2 * s, oy: hh / 2 - (b.minY + b.maxY) / 2 * s });
  }, [d]);
  const onSize = useCallback((w: number, hh: number) => {
    area.current = { w, h: hh };
    if (!fitted.current) { fitted.current = true; fit(); }
  }, [fit]);

  const switchMode = (m: Mode) => { setMode(m); setSizeEdit(null); setMenu(false); if (m !== 'draw') setSel({ piece: null }); };

  // Keyboard: undo / redo / delete / escape.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.piece && !sel.cutout) { commit(deletePiece(d, sel.piece)); setSel({ piece: null }); }
      else if (e.key === 'Escape') { setSel({ piece: null }); setSizeEdit(null); setMenu(false); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const piece = mode === 'draw' ? findPiece(d, sel.piece) : undefined;
  const panel = piece && <Panel d={d} sel={sel} piece={piece} commit={commit} select={s => { setSel(s); setSizeEdit(null); }} />;

  return (
    <div className="flex h-full select-none flex-col bg-canvas text-ink">
      <div className="relative min-h-0 flex-1">
        <Canvas d={d} mode={mode} sel={sel} view={view} tools={tools} setView={setView} live={live} commit={commit}
          select={s => { setSel(s); setSizeEdit(null); setMenu(false); }} editSize={(id, i, at) => { setSizeEdit({ id, i, at }); setMenu(false); }} onSize={onSize} />
        <button type="button" data-ui id="fit" onClick={() => fit()} aria-label="Fit"
          className="absolute right-3 top-3 flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white/95 px-3 text-[14px] font-medium text-slate-600 shadow-sm active:bg-slate-50"
          style={{ top: 'max(12px, env(safe-area-inset-top, 0px))', right: 'max(12px, env(safe-area-inset-right, 0px))' }}>
          <IFit />Fit
        </button>
        {wide && panel && (
          <div data-ui className="absolute left-3 top-3 w-[320px] max-w-[calc(100%-24px)] rounded-2xl border border-line bg-white shadow-lg"
            style={{ left: 'max(12px, env(safe-area-inset-left, 0px))' }}>{panel}</div>
        )}
        {sizeEdit && <SizeEditor d={d} edit={sizeEdit} close={() => setSizeEdit(null)} commit={commit} />}
        {menu && <Menu d={d} setD={commit} close={() => setMenu(false)} onNew={() => { commit(emptyDrawing()); setSel({ piece: null }); fit(emptyDrawing()); }} />}
      </div>

      <div className="border-t border-line bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)' }}>
        {!wide && panel ? panel : (
          <>
            <Options mode={mode} tools={tools} setTools={setTools} profile={d.profile} setProfile={p => commit({ ...d, profile: p })} />
            <nav className="flex items-stretch px-0.5 py-1.5 min-[360px]:gap-1 min-[360px]:px-2" aria-label="Tools">
              <div className="flex min-w-0 flex-1 min-[360px]:gap-1">
                {MODES.map(m => (
                  <button key={m.v} type="button" id={`mode-${m.v}`} aria-pressed={mode === m.v} onClick={() => switchMode(m.v)}
                    className={`flex h-[52px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[12px] font-medium sm:flex-row sm:gap-2 sm:text-[14px] ${mode === m.v ? 'bg-mint-50 text-mint-700' : 'text-slate-500 active:bg-slate-50'}`}>
                    {m.icon}<span className="truncate">{m.label}</span>
                  </button>
                ))}
              </div>
              <div className="my-2 w-px bg-line" />
              <div className="flex items-center">
                <IconBtn label="Undo" id="undo" onClick={undo} disabled={!h.past.length}><IUndo /></IconBtn>
                <IconBtn label="Redo" id="redo" onClick={redo} disabled={!h.future.length}><IRedo /></IconBtn>
                <IconBtn label="More" id="more" onClick={() => { setMenu(m => !m); setSizeEdit(null); }}><IMore /></IconBtn>
              </div>
            </nav>
          </>
        )}
      </div>
    </div>
  );
}

function Options({ mode, tools: t, setTools, profile, setProfile }: { mode: Mode; tools: Tools; setTools: (p: Partial<Tools>) => void; profile: EdgeProfile; setProfile: (p: EdgeProfile) => void }) {
  const dot = (c: string, sq = false) => <span className={`h-3 w-3 shrink-0 ${sq ? 'rounded-[3px]' : 'rounded-full'}`} style={{ background: c }} />;
  return (
    <div id="options" className="flex items-center gap-2 overflow-x-auto px-3 pb-1 pt-2.5 [scrollbar-width:none]">
      {mode === 'draw' && <SizeField id="opt-depth" label="Depth" value={t.depth} min={1} max={120} onCommit={depth => setTools({ depth })} />}
      {mode === 'edges' && <>
        {EDGE_TYPES.map(e => <Chip key={e.v} id={`edge-${e.v}`} on={t.edge === e.v} onClick={() => setTools({ edge: e.v })} swatch={dot(e.color)}>{e.label}</Chip>)}
        <Chip id="edge-backsplash" on={t.edge === 'backsplash'} onClick={() => setTools({ edge: 'backsplash' })} swatch={dot(ROLE_COLOR.backsplash, true)}>Backsplash</Chip>
        <Chip id="edge-waterfall" on={t.edge === 'waterfall'} onClick={() => setTools({ edge: 'waterfall' })} swatch={dot(ROLE_COLOR.waterfall, true)}>Waterfall</Chip>
        <span className="mx-1 h-7 w-px shrink-0 bg-line" />
        {t.edge === 'backsplash' && <SizeField id="opt-splash-h" label="Height" value={t.splashH} min={0.5} max={120} onCommit={splashH => setTools({ splashH })} />}
        {t.edge === 'waterfall' && <SizeField id="opt-fall-h" label="Height" value={t.fallH} min={1} max={120} onCommit={fallH => setTools({ fallH })} />}
        <label className="flex shrink-0 items-center gap-1.5 text-[13px] text-slate-500" htmlFor="opt-profile">
          Profile
          <select id="opt-profile" value={profile === 'none' ? 'flat_polish' : profile} onChange={e => setProfile(e.target.value as EdgeProfile)}
            className="h-11 rounded-lg border border-line bg-white px-2 text-[16px] text-ink">
            {PROFILES.map(p => <option key={p} value={p}>{EDGE_LABELS[p]}</option>)}
          </select>
        </label>
      </>}
      {mode === 'curves' && <>
        <Chip id="curve-corner" on={t.curve === 'corner'} onClick={() => setTools({ curve: 'corner' })}>Corner</Chip>
        <Chip id="curve-arch" on={t.curve === 'arch'} onClick={() => setTools({ curve: 'arch' })}>Arch</Chip>
        <span className="mx-1 h-7 w-px shrink-0 bg-line" />
        {t.curve === 'corner'
          ? <SizeField id="opt-radius" label="Radius" value={t.radius} min={0.25} max={120} onCommit={radius => setTools({ radius })} />
          : <>
            <Chip id="arch-out" on={t.archDir === 'out'} onClick={() => setTools({ archDir: 'out' })}>Out</Chip>
            <Chip id="arch-in" on={t.archDir === 'in'} onClick={() => setTools({ archDir: 'in' })}>In</Chip>
            <SizeField id="opt-arch" label="Depth" value={t.archH} min={0.25} max={120} onCommit={archH => setTools({ archH })} />
          </>}
      </>}
      {mode === 'bumps' && <>
        <Chip id="bump-out" on={t.bumpDir === 'out'} onClick={() => setTools({ bumpDir: 'out' })}>Out</Chip>
        <Chip id="bump-in" on={t.bumpDir === 'in'} onClick={() => setTools({ bumpDir: 'in' })}>In</Chip>
        <span className="mx-1 h-7 w-px shrink-0 bg-line" />
        <SizeField id="opt-bump-len" label="Length" value={t.bumpLen} min={1} max={600} onCommit={bumpLen => setTools({ bumpLen })} />
        <SizeField id="opt-bump-depth" label="Depth" value={t.bumpDepth} min={0.25} max={120} onCommit={bumpDepth => setTools({ bumpDepth })} />
      </>}
    </div>
  );
}

/** Type a side's length where its label was. */
function SizeEditor({ d, edit, close, commit }: { d: Drawing; edit: { id: string; i: number; at: Pt }; close: () => void; commit: (d: Drawing) => void }) {
  const p = findPiece(d, edit.id);
  const cur = p ? chord(p, edit.i) : 0;
  const [text, setText] = useState(fmtLength(cur));
  const r = useAutoFocus<HTMLInputElement>();
  if (!p) return null;
  const ok = () => {
    const n = parseLength(text);
    if (n != null && n >= 1 && n <= 1200 && Math.abs(n - cur) > 1e-9) {
      if (p.attach) { if (edit.i === 1 || edit.i === 3) commit(updatePiece(d, p.id, q => ({ ...q, h: n }))); }
      else commit(updatePiece(d, p.id, q => setEdgeLength(q, edit.i, n)));
    }
    close();
  };
  return (
    <form data-ui id="size-editor" onSubmit={e => { e.preventDefault(); ok(); }}
      className="absolute z-10 flex items-center gap-1 rounded-xl border border-mint-500 bg-white p-1 shadow-lg"
      style={{ left: Math.max(8, edit.at.x - 80), top: Math.max(8, edit.at.y - 26) }}>
      <input ref={r} id="size-input" value={text} onChange={e => setText(e.target.value)} aria-label="Length in inches" autoComplete="off" spellCheck={false}
        enterKeyHint="done" onKeyDown={e => { if (e.key === 'Escape') close(); }}
        className="h-11 w-[104px] rounded-lg px-2 text-[17px] tabular-nums text-ink outline-none" />
      <span className="-ml-1 pr-1 text-slate-400">″</span>
      <button type="submit" aria-label="Set length" className="flex h-11 w-11 items-center justify-center rounded-lg bg-mint-500 text-white active:bg-mint-600"><ICheck /></button>
    </form>
  );
}

/** ⋯ : the totals the drawing adds up to, and starting over. */
function Menu({ d, close, onNew }: { d: Drawing; setD: (d: Drawing) => void; close: () => void; onNew: () => void }) {
  const t = useMemo(() => takeoff(d), [d]);
  const [sure, setSure] = useState(false);
  const fin = Object.entries(t.edgeLF).filter(([k, v]) => k !== 'mitered' && v);
  const rows: [string, string][] = [
    ['Counters', `${t.counterSqFt.toFixed(2)} sq ft`],
    ...(t.splashSqFt ? [['Backsplash', `${t.splashSqFt.toFixed(2)} sq ft`] as [string, string]] : []),
    ...fin.map(([, v]) => ['Finished', `${v!.toFixed(2)} ft`] as [string, string]),
    ...(t.edgeLF.mitered ? [['Mitered', `${t.edgeLF.mitered.toFixed(2)} ft`] as [string, string]] : []),
    ...(t.applianceLF ? [['Appliance', `${t.applianceLF.toFixed(2)} ft`] as [string, string]] : []),
    ...(t.waterfalls ? [['Waterfalls', String(t.waterfalls)] as [string, string]] : []),
  ];
  const cuts = CUTOUT_KINDS.map(k => [CUTOUTS[k].label, d.pieces.reduce((n, p) => n + p.cutouts.filter(c => c.kind === k).length, 0)] as const).filter(([, n]) => n);
  return (
    <>
      <div data-ui className="absolute inset-0 z-10" onPointerDown={close} />
      <div data-ui id="menu" className="absolute bottom-2 right-2 z-20 w-[300px] max-w-[calc(100%-16px)] rounded-2xl border border-line bg-white p-4 shadow-lg">
        <div className="mb-2 text-[16px] font-semibold">Totals</div>
        <dl id="totals" className="text-[14px]">
          {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-slate-100 py-2"><dt className="text-slate-500">{k}</dt><dd className="tabular-nums font-medium">{v}</dd></div>)}
          {cuts.map(([k, n]) => <div key={k} className="flex justify-between gap-3 border-b border-slate-100 py-2"><dt className="text-slate-500">{k}</dt><dd className="tabular-nums font-medium">{n}</dd></div>)}
          <div className="flex justify-between gap-3 py-2 text-[15px]"><dt className="font-semibold">Total</dt><dd id="total-sqft" className="tabular-nums font-semibold">{t.totalSqFt.toFixed(2)} sq ft</dd></div>
        </dl>
        <button type="button" id="new-drawing" disabled={!d.pieces.length}
          onClick={() => { if (sure) { onNew(); close(); } else setSure(true); }}
          className={`mt-2 h-11 w-full rounded-lg border text-[14px] font-medium disabled:opacity-40 ${sure ? 'border-red-500 bg-red-50 text-red-700' : 'border-line text-slate-700'}`}>
          {sure ? 'Clear the drawing?' : 'New drawing'}
        </button>
      </div>
    </>
  );
}
