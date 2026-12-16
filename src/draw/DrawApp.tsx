// Draw/Layout tool: drag to draw counters. One canvas and one short bottom bar.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Drawing, Pt, emptyDrawing, parseDrawing } from './model';
import { areaIn, chord, depthDims, edgeVec, fmtLength, mul, outward, parseLength, setDepth, setEdgeLength, sqft, toWorld, unionBox, unit, add, worldBox } from './geometry';
import { deletePiece, findPiece, updatePiece } from './ops';
import { Canvas } from './Canvas';
import { IconBtn, SizeField, useAutoFocus } from './fields';
import { ICheck, IFit, IMore, INext, IRedo, IUndo } from './icons';

export interface Sel { piece: string | null }
export interface View { s: number; ox: number; oy: number }

const KEY = 'draw-layout-tool:v1';
const load = (): Drawing => { try { const s = localStorage.getItem(KEY); return s ? parseDrawing(JSON.parse(s)) : emptyDrawing(); } catch { return emptyDrawing(); } };
const loadDepth = (): number => { try { const n = Number(JSON.parse(localStorage.getItem(KEY + ':tools') || '{}').depth); return n > 0 ? n : 25.5; } catch { return 25.5; } };

export default function DrawApp() {
  const [h, setH] = useState(() => ({ past: [] as Drawing[], now: load(), future: [] as Drawing[] }));
  const d = h.now;
  const [sel, setSel] = useState<Sel>({ piece: null });
  const [depth, setDepthState] = useState(loadDepth);
  const [view, setView] = useState<View>({ s: 3, ox: 40, oy: 80 });
  const [sizeEdit, setSizeEdit] = useState<{ id: string; i: number; at: Pt } | null>(null);
  const [menu, setMenu] = useState(false);
  const area = useRef({ w: 0, h: 0 });
  const fitted = useRef(false);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage off: still works */ } }, [d]);
  const setDepth = (n: number) => { setDepthState(n); try { localStorage.setItem(KEY + ':tools', JSON.stringify({ depth: n })); } catch { /* ignore */ } };

  const live = useCallback((n: Drawing) => setH(x => ({ ...x, now: n })), []);
  const commit = useCallback((n: Drawing, base?: Drawing) => setH(x => (n === (base ?? x.now) ? x : { past: [...x.past.slice(-99), base ?? x.now], now: n, future: [] })), []);
  const undo = () => setH(x => (x.past.length ? { past: x.past.slice(0, -1), now: x.past[x.past.length - 1], future: [x.now, ...x.future] } : x));
  const redo = () => setH(x => (x.future.length ? { past: [...x.past, x.now], now: x.future[0], future: x.future.slice(1) } : x));

  // Keep the selection valid through undo / delete.
  useEffect(() => { if (sel.piece && !findPiece(d, sel.piece)) setSel({ piece: null }); }, [d, sel]);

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

  const piece = findPiece(d, sel.piece);
  const remove = (id: string) => { commit(deletePiece(d, id)); setSel({ piece: null }); setSizeEdit(null); setMenu(false); };
  const del = () => { if (piece) remove(piece.id); };

  // Keyboard: undo / redo / delete / escape.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') del();
      else if (e.key === 'Escape') { setSel({ piece: null }); setSizeEdit(null); setMenu(false); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  return (
    <div className="flex h-full select-none flex-col bg-canvas text-ink">
      <div className="relative min-h-0 flex-1">
        <Canvas d={d} sel={sel} view={view} depth={depth} setView={setView} live={live} commit={commit}
          select={s => { setSel(s); setSizeEdit(null); setMenu(false); }} editSize={(id, i, at) => { setSizeEdit({ id, i, at }); setSel({ piece: id }); setMenu(false); }} onSize={onSize} remove={remove} />
        <button type="button" data-ui id="fit" onClick={() => fit()} aria-label="Fit"
          className="absolute right-3 top-3 flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white/95 px-3 text-[14px] font-medium text-slate-600 shadow-sm active:bg-slate-50"
          style={{ top: 'max(12px, env(safe-area-inset-top, 0px))', right: 'max(12px, env(safe-area-inset-right, 0px))' }}>
          <IFit />Fit
        </button>
        {sizeEdit && <SizeEditor key={sizeEdit.id + ':' + sizeEdit.i} d={d} view={view} edit={sizeEdit} close={() => setSizeEdit(null)} commit={commit}
          go={i => setSizeEdit(e => e && { ...e, i })} />}
        {menu && <Menu d={d} close={() => setMenu(false)} onNew={() => { commit(emptyDrawing()); setSel({ piece: null }); fit(emptyDrawing()); }} />}
      </div>

      <nav className="flex min-h-[64px] items-center gap-2 border-t border-line bg-white px-3 py-2" aria-label="Tools"
        style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom, 0px))', paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))', paddingRight: 'max(12px, env(safe-area-inset-right, 0px))' }}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {piece
            ? <span id="pp-sqft" className="truncate text-[15px] font-medium tabular-nums">{sqft(areaIn(piece)).toFixed(2)} sq ft</span>
            : <SizeField id="opt-depth" label="Depth" value={depth} min={1} max={120} onCommit={setDepth} />}
        </div>
        <div className="flex shrink-0 items-center">
          <IconBtn label="Undo" id="undo" onClick={undo} disabled={!h.past.length}><IUndo /></IconBtn>
          <IconBtn label="Redo" id="redo" onClick={redo} disabled={!h.future.length}><IRedo /></IconBtn>
          <IconBtn label="More" id="more" onClick={() => { setMenu(m => !m); setSizeEdit(null); }}><IMore /></IconBtn>
        </div>
      </nav>
    </div>
  );
}

/** Type a side's length (or a leg's depth) where its label was. ✓ or Enter sets it; Next or Tab
 *  sets it and moves on clockwise (Shift+Tab goes back). */
function SizeEditor({ d, view, edit, close, commit, go }: {
  d: Drawing; view: View; edit: { id: string; i: number; at: Pt }; close: () => void; commit: (d: Drawing) => void; go: (i: number) => void;
}) {
  const p = findPiece(d, edit.id);
  const N = p?.pts.length ?? 0, dims = p ? depthDims(p) : [], dim = edit.i >= N ? dims[edit.i - N] : undefined;
  const cur = !p ? 0 : dim ? dim.t : chord(p, edit.i);
  const [text, setText] = useState(fmtLength(cur));
  const [pos, setPos] = useState(edit.at);
  const r = useAutoFocus<HTMLInputElement>();
  // Sit on the label being edited (it moves as sizes change).
  useLayoutEffect(() => {
    const c = document.getElementById('canvas'), el = document.querySelector(`[data-k=label][data-id="${edit.id}"][data-i="${edit.i}"]`);
    if (c && el) { const a = el.getBoundingClientRect(), b = c.getBoundingClientRect(); setPos({ x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top }); }
    else if (p && edit.i < N) {
      const mid = add(p.pts[edit.i], mul(edgeVec(p.pts, edit.i), 0.5)), w = toWorld(p, add(mid, mul(outward(unit(edgeVec(p.pts, edit.i))), 20 / view.s)));
      setPos({ x: w.x * view.s + view.ox, y: w.y * view.s + view.oy });
    }
  }, [d, view, edit.id, edit.i]);
  if (!p || (edit.i >= N && !dim)) return null;
  const apply = () => {
    const n = parseLength(text);
    if (n == null || !(n >= 1 && n <= 1200) || Math.abs(n - cur) < 1e-9) return;
    if (dim) { const np = setDepth(p, dim, n); if (np) commit(updatePiece(d, p.id, () => np)); }
    else commit(updatePiece(d, p.id, q => setEdgeLength(q, edit.i, n)));
  };
  const total = N + dims.length;
  const step = (k: number) => { apply(); go((edit.i + k + total) % total); };
  return (
    <form data-ui id="size-editor" onSubmit={e => { e.preventDefault(); apply(); close(); }}
      className="absolute z-10 flex items-center gap-1 rounded-xl border border-mint-500 bg-white p-1 shadow-lg"
      style={{ left: Math.max(8, pos.x - 80), top: Math.max(8, pos.y - 26) }}>
      <input ref={r} id="size-input" value={text} onChange={e => setText(e.target.value)} aria-label={dim ? 'Depth in inches' : 'Length in inches'} autoComplete="off" spellCheck={false}
        enterKeyHint="done" onKeyDown={e => {
          if (e.key === 'Escape') close();
          else if (e.key === 'Tab') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
        }}
        className="h-11 w-[104px] rounded-lg px-2 text-[17px] tabular-nums text-ink outline-none" />
      <span className="-ml-1 pr-1 text-slate-400">″</span>
      <button type="submit" id="size-ok" aria-label="Done" title="Done (Enter)" className="flex h-11 w-11 items-center justify-center rounded-lg bg-mint-500 text-white active:bg-mint-600"><ICheck /></button>
      <button type="button" id="size-next" aria-label="Next side" title="Next side (Tab)" onClick={() => step(1)}
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-line text-slate-600 active:bg-slate-50"><INext /></button>
    </form>
  );
}

/** ⋯ : start over. */
function Menu({ d, close, onNew }: { d: Drawing; close: () => void; onNew: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <>
      <div data-ui className="absolute inset-0 z-10" onPointerDown={close} />
      <div data-ui id="menu" className="absolute bottom-2 right-2 z-20 w-[240px] max-w-[calc(100%-16px)] rounded-2xl border border-line bg-white p-2 shadow-lg">
        <button type="button" id="new-drawing" disabled={!d.pieces.length}
          onClick={() => { if (sure) { onNew(); close(); } else setSure(true); }}
          className={`h-11 w-full rounded-lg border text-[14px] font-medium disabled:opacity-40 ${sure ? 'border-red-500 bg-red-50 text-red-700' : 'border-line text-slate-700'}`}>
          {sure ? 'Clear the drawing?' : 'New drawing'}
        </button>
      </div>
    </>
  );
}
