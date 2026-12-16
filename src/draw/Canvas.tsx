// The drawing surface: SVG pieces in a pan/zoom view, with HTML size labels on top.
// Drag on empty space draws a run; drag a side to push it; drag inside to move; two fingers pan/zoom.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Drawing, Piece, Pt } from './model';
import { RunState, finishRun, runPiece, startRun, stepRun } from './run';
import {
  chord, depthDims, distToSeg, edgePath, edgeVec, fmtLength, inside, mul, outlinePath, outward, polyArea, pushEdgeClean, rad, rotV,
  snapBox, snapTo, sub, add, thickness, toWorld, unit, worldBox, dot,
} from './geometry';
import { addPiece, findPiece, movePiece, nextName, updatePiece } from './ops';
import type { Sel, View } from './DrawApp';

const half = (n: number) => Math.round(n * 2) / 2;

type Target = { k: string; id: string; i: number };
type G =
  | { k: 'pan'; sx: number; sy: number; v0: View }
  | { k: 'run'; st: RunState }
  | { k: 'move'; id: string; base: Drawing; w0: Pt; sx: number; sy: number; moved: boolean }
  | { k: 'handle'; id: string; i: number; base: Drawing; w0: Pt; last: Drawing }
  | { k: 'tap'; t: Target; sx: number; sy: number; w: Pt; v0: View; base: Drawing }
  | { k: 'pinch'; d0: number; m0: Pt; v0: View };

export interface CanvasProps {
  d: Drawing; sel: Sel; view: View; depth: number;
  setView: (v: View) => void;
  live: (d: Drawing) => void;
  commit: (d: Drawing, base?: Drawing) => void;
  select: (s: Sel) => void;
  editSize: (id: string, i: number, at: Pt) => void;
  remove: (id: string) => void;
  onSize: (w: number, h: number) => void;
}

export function Canvas(props: CanvasProps) {
  const { d, sel, view: v } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const P = useRef(props); P.current = props;
  const g = useRef<G | null>(null);
  const ptrs = useRef(new Map<number, Pt>());
  const [draft, setDraft] = useState<{ pts: Pt[]; ok: boolean; corners: Pt[]; cur: Pt } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ id: string; i: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setSize({ w: r.width, h: r.height }); P.current.onSize(r.width, r.height); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel / trackpad: zoom about the pointer (needs a non-passive listener to stop page zoom).
  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view } = P.current, r = el.getBoundingClientRect(), m = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5 && e.deltaMode === 0 && Math.abs(e.deltaY) < 40) {
        P.current.setView({ ...view, ox: view.ox - e.deltaX, oy: view.oy - e.deltaY }); return;
      }
      zoomAt(m, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomAt = (m: Pt, k: number) => {
    const view = P.current.view, s = Math.min(40, Math.max(0.4, view.s * k)), f = s / view.s;
    P.current.setView({ s, ox: m.x - (m.x - view.ox) * f, oy: m.y - (m.y - view.oy) * f });
  };

  const toW = (q: Pt): Pt => { const view = P.current.view; return { x: (q.x - view.ox) / view.s, y: (q.y - view.oy) / view.s }; };
  const toS = (q: Pt): Pt => ({ x: q.x * v.s + v.ox, y: q.y * v.s + v.oy });
  const at = (e: { clientX: number; clientY: number }): Pt => { const r = wrap.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  /** World point snapped to other pieces' sides, else to the half inch. */
  const snapW = (w: Pt): Pt => {
    const { d, view } = P.current, boxes = d.pieces.map(worldBox), tol = 12 / view.s;
    let best: Pt | null = null, bd = 13 / view.s;
    for (const p of d.pieces) for (const q of p.pts) { const c = toWorld(p, q), dd = Math.hypot(c.x - w.x, c.y - w.y); if (dd < bd) { bd = dd; best = c; } }
    if (best) return best;
    const sx = snapTo(w.x, boxes.flatMap(b => [b.minX, b.maxX]), tol), sy = snapTo(w.y, boxes.flatMap(b => [b.minY, b.maxY]), tol);
    return { x: sx === w.x ? half(w.x) : sx, y: sy === w.y ? half(w.y) : sy };
  };

  /** The side nearest a screen point, if close enough to grab: 18px out, less inside a thin leg. */
  const hitEdge = (q: Pt, only?: string, R = 18): { id: string; i: number; dist: number } | null => {
    const { d, view } = P.current;
    let best: { id: string; i: number; dist: number } | null = null;
    for (const p of d.pieces) {
      if (p.attach || (only && p.id !== only)) continue;
      const sp = p.pts.map(x => { const w = toWorld(p, x); return { x: w.x * view.s + view.ox, y: w.y * view.s + view.oy }; });
      const inP = inside(sp, q);
      for (let i = 0; i < sp.length; i++) {
        const a = sp[i], b = sp[(i + 1) % sp.length], dist = distToSeg(q, a, b);
        if (dist > R || (best && dist >= best.dist)) continue;
        if (inP) {
          const inw = mul(outward(unit(sub(b, a))), -1), ab = sub(b, a);
          const t = Math.max(0, Math.min(1, dot(sub(q, a), ab) / (dot(ab, ab) || 1))), foot = add(a, mul(ab, t));
          if (dist > Math.min(R, 0.4 * thickness(sp, add(foot, mul(inw, 1e-3)), inw))) continue;
        }
        best = { id: p.id, i, dist };
      }
    }
    return best;
  };
  const cursorFor = (h: { id: string; i: number }) => {
    const p = findPiece(P.current.d, h.id);
    if (!p) return 'default';
    const u = unit(rotV(edgeVec(p.pts, h.i), rad(p.rot)));
    return Math.abs(u.x) > 0.92 ? 'ns-resize' : Math.abs(u.y) > 0.92 ? 'ew-resize' : 'move';
  };

  const down = (e: React.PointerEvent) => {
    const el = wrap.current!;
    if ((e.target as HTMLElement).closest('[data-ui]')) return; // floating buttons handle themselves
    const q = at(e);
    ptrs.current.set(e.pointerId, q);
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const { d, view } = P.current;
    if (ptrs.current.size === 2) {
      const cur = g.current;
      if (cur && 'base' in cur) P.current.live(cur.base);
      setDraft(null);
      const [a, b] = [...ptrs.current.values()];
      g.current = { k: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: view };
      return;
    }
    if (ptrs.current.size > 2) return;
    const el2 = (e.target as Element).closest('[data-k]') as HTMLElement | SVGElement | null;
    let t: Target | null = el2 ? { k: el2.dataset.k!, id: el2.dataset.id!, i: +(el2.dataset.i ?? -1) } : null;
    // On a label, only a press right on its side grabs the side.
    const side = t?.k === 'label' ? hitEdge(q, t.id, 6) : hitEdge(q);
    if (side) t = { k: 'edge', id: side.id, i: side.i };
    // Right-click a piece to delete it; right- or middle-drag elsewhere pans.
    if (e.button === 2 && t) { ptrs.current.delete(e.pointerId); setHover(null); P.current.remove(t.id); return; }
    if (e.button === 1 || e.button === 2) { g.current = { k: 'pan', sx: q.x, sy: q.y, v0: view }; return; }
    const w = toW(q);
    if (t?.k === 'label') { g.current = { k: 'tap', t, sx: q.x, sy: q.y, w, v0: view, base: d }; return; }
    if (t?.k === 'piece' || t?.k === 'edge') {
      if (P.current.sel.piece !== t.id) P.current.select({ piece: t.id });
      // Grab a side to push it in or out; grab inside to move the piece.
      g.current = t.k === 'edge' ? { k: 'handle', id: t.id, i: t.i, base: d, w0: w, last: d } : { k: 'move', id: t.id, base: d, w0: w, sx: q.x, sy: q.y, moved: false };
      return;
    }
    g.current = { k: 'run', st: startRun(snapW(w)) };
  };

  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) {
      // Mouse hover: show which side a press would grab.
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const q = at(e), tgt = (e.target as Element).closest('[data-k]') as HTMLElement | SVGElement | null;
      const h = tgt?.dataset.k === 'label' ? hitEdge(q, tgt.dataset.id, 6) : hitEdge(q);
      const nh = h ? { id: h.id, i: h.i } : null;
      setHover(o => (o?.id === nh?.id && o?.i === nh?.i ? o : nh));
      wrap.current!.style.cursor = nh ? cursorFor(nh) : tgt?.dataset.k === 'label' ? 'pointer' : tgt?.dataset.k === 'piece' ? 'move' : 'crosshair';
      return;
    }
    const q = at(e);
    ptrs.current.set(e.pointerId, q);
    const cur = g.current;
    if (!cur) return;
    const { view } = P.current;
    if (cur.k === 'pinch') {
      if (ptrs.current.size < 2) return;
      const [a, b] = [...ptrs.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.min(40, Math.max(0.4, cur.v0.s * dist / (cur.d0 || 1)));
      const wx = (cur.m0.x - cur.v0.ox) / cur.v0.s, wy = (cur.m0.y - cur.v0.oy) / cur.v0.s;
      P.current.setView({ s, ox: m.x - wx * s, oy: m.y - wy * s });
      return;
    }
    if (cur.k === 'pan') { P.current.setView({ ...cur.v0, ox: cur.v0.ox + q.x - cur.sx, oy: cur.v0.oy + q.y - cur.sy }); return; }
    if (cur.k === 'tap') {
      if (Math.hypot(q.x - cur.sx, q.y - cur.sy) < 8) return;
      g.current = { k: 'move', id: cur.t.id, base: cur.base, w0: cur.w, sx: cur.sx, sy: cur.sy, moved: false }; // dragging a label moves its piece
      move(e); return;
    }
    const w = toW(q);
    if (cur.k === 'run') {
      const r = stepRun(cur.st, w, P.current.depth);
      cur.st = r.st;
      setDraft(r.run ? { pts: r.run.pts, ok: r.run.ok, corners: r.st.path.slice(1), cur: w } : null);
      return;
    }
    if (cur.k === 'move') {
      if (!cur.moved && Math.hypot(q.x - cur.sx, q.y - cur.sy) < 5) return;
      cur.moved = true;
      const p = findPiece(cur.base, cur.id);
      if (!p || p.attach) return;
      let dx = half(w.x - cur.w0.x), dy = half(w.y - cur.w0.y);
      const b0 = worldBox(p), others = cur.base.pieces.filter(o => o.id !== p.id && o.attach?.piece !== p.id).map(worldBox);
      const sn = snapBox({ minX: b0.minX + dx, maxX: b0.maxX + dx, minY: b0.minY + dy, maxY: b0.maxY + dy }, others, 12 / view.s);
      dx += sn.x; dy += sn.y;
      P.current.live(movePiece(cur.base, cur.id, dx, dy));
      return;
    }
    if (cur.k === 'handle') {
      const p = findPiece(cur.base, cur.id);
      if (!p) return;
      const n = rotV(outward(unit(edgeVec(p.pts, cur.i))), rad(p.rot));
      const by = half(dot(sub(w, cur.w0), n));
      // Pushed back onto a corner, the corner goes; a push that breaks the outline is ignored.
      const np = by ? pushEdgeClean(p, cur.i, by) : p;
      if (np) { cur.last = updatePiece(cur.base, cur.id, () => np); P.current.live(cur.last); }
      return;
    }
  };

  const up = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.delete(e.pointerId);
    const cur = g.current;
    if (!cur) return;
    if (cur.k === 'pinch') { if (ptrs.current.size === 0) g.current = null; return; }
    if (ptrs.current.size) return;
    g.current = null;
    const { d, depth } = P.current;
    if (cur.k === 'run') {
      setDraft(null);
      const pts = finishRun(cur.st, depth);
      if (!pts) { P.current.select({ piece: null }); return; }
      const p = runPiece(pts, nextName(d));
      P.current.commit(addPiece(d, p));
      P.current.select({ piece: p.id });
      return;
    }
    if (cur.k === 'handle') setHover(null);
    if (cur.k === 'move' || cur.k === 'handle') {
      if (d !== cur.base) P.current.commit(d, cur.base);
      return;
    }
    if (cur.k === 'tap' && findPiece(d, cur.t.id)) P.current.editSize(cur.t.id, cur.t.i, { x: cur.sx, y: cur.sy });
  };

  const cancel = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    const cur = g.current;
    if (cur && 'base' in cur && cur.k !== 'tap') P.current.live(cur.base);
    setDraft(null);
    if (!ptrs.current.size) g.current = null;
  };

  // ---------- render ----------
  const px = 1 / v.s;
  const grid = v.s * 12;
  const bg: CSSProperties = {
    backgroundColor: '#F8FAFC',
    backgroundImage: grid >= 14 ? 'linear-gradient(#E2E8F0 1px, transparent 1px), linear-gradient(90deg, #E2E8F0 1px, transparent 1px)' : 'none',
    backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${v.ox}px ${v.oy}px`,
  };
  const S = (p: Piece, q: Pt) => toS(toWorld(p, q));

  return (
    <div ref={wrap} className="absolute inset-0 touch-none select-none overflow-hidden" style={bg} id="canvas"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={() => setHover(null)} onContextMenu={e => e.preventDefault()}>
      <svg width={size.w} height={size.h} className="absolute inset-0 block">
        <g transform={`translate(${v.ox} ${v.oy}) scale(${v.s})`}>
          {d.pieces.map(p => {
            const on = p.id === sel.piece;
            return (
              <g key={p.id} transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`} data-k="piece" data-id={p.id}>
                <path d={outlinePath(p)} fill={on ? '#D1FAE5' : '#ECFDF5'} fillRule="evenodd"
                  stroke={on ? '#059669' : '#334155'} strokeWidth={(on ? 2.5 : 1.5) * px} data-k="piece" data-id={p.id} />
                {!p.attach && depthDims(p).map((m, k) => m.t * v.s >= 24 && (
                  <g key={'dd' + k} pointerEvents="none" stroke="#94A3B8" strokeWidth={px}>
                    <line x1={m.from.x} y1={m.from.y} x2={m.to.x} y2={m.to.y} strokeDasharray={`${3 * px} ${3 * px}`} />
                  </g>
                ))}
                {(() => {
                  const h = hover ?? (g.current?.k === 'handle' ? { id: g.current.id, i: g.current.i } : null);
                  return h?.id === p.id && h.i < p.pts.length
                    ? <path d={edgePath(p, h.i)} fill="none" stroke="#10B981" strokeWidth={5 * px} strokeLinecap="round" pointerEvents="none" />
                    : null;
                })()}
              </g>
            );
          })}
          {draft && <path d={'M ' + draft.pts.map(q => `${q.x} ${q.y}`).join(' L ') + ' Z'} fill={draft.ok ? '#ECFDF5' : 'none'}
            stroke={draft.ok ? '#10B981' : '#DC2626'} strokeWidth={2 * px} strokeDasharray={`${6 * px} ${4 * px}`} />}
          {draft?.corners.map((q, k) => <circle key={k} cx={q.x} cy={q.y} r={5 * px} fill="#059669" />)}
        </g>
      </svg>

      {/* Sizes on every side (tap one on the selected piece to type it). */}
      {d.pieces.map(p => p.pts.map((_, i) => {
        if (p.attach) return null;
        const c = chord(p, i);
        if (c * v.s < 46) return null;
        const u = unit(edgeVec(p.pts, i)), n = outward(u), mid = add(p.pts[i], mul(edgeVec(p.pts, i), 0.5));
        const depth = thickness(p.pts, mid, mul(n, -1));
        const inside = depth * v.s >= 92;
        const inset = p.edges[i].arch < 0 ? -p.edges[i].arch : 0;
        const pos = S(p, add(mid, mul(n, inside ? -(inset + 34 * px) : (p.edges[i].arch > 0 ? p.edges[i].arch : 0) + 20 * px)));
        const live = p.id === sel.piece;
        return (
          <button key={p.id + 'l' + i} type="button" data-k="label" data-id={p.id} data-i={i} tabIndex={live ? 0 : -1}
            aria-label={`Side ${fmtLength(c)} inches`}
            onClick={e => { if (e.detail === 0 && live) props.editSize(p.id, i, pos); }}
            className="absolute flex h-11 min-w-11 items-center justify-center px-0.5"
            style={{ left: pos.x, top: pos.y, transform: 'translate(-50%,-50%)', pointerEvents: live ? 'auto' : 'none' }}>
            <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[13px] font-medium leading-tight tabular-nums ${live ? 'bg-white text-mint-700 shadow-sm ring-1 ring-mint-300' : 'bg-white/80 text-slate-600'}`}>
              {fmtLength(c)}″
            </span>
          </button>
        );
      }))}

      {/* Leg depths with no end to measure them on (the middle of a U). */}
      {d.pieces.map(p => !p.attach && depthDims(p).map((m, k) => {
        if (m.t * v.s < 24) return null;
        const pos = S(p, mul(add(m.from, m.to), 0.5)), live = p.id === sel.piece, i = p.pts.length + k;
        return (
          <button key={p.id + 'd' + k} type="button" data-k="label" data-id={p.id} data-i={i} tabIndex={live ? 0 : -1}
            aria-label={`Depth ${fmtLength(m.t)} inches`}
            onClick={e => { if (e.detail === 0 && live) props.editSize(p.id, i, pos); }}
            className="absolute flex h-11 min-w-11 items-center justify-center px-0.5"
            style={{ left: pos.x, top: pos.y, transform: 'translate(-50%,-50%)', pointerEvents: live ? 'auto' : 'none' }}>
            <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[13px] font-medium leading-tight tabular-nums ${live ? 'bg-white text-mint-700 shadow-sm ring-1 ring-mint-300' : 'bg-white/80 text-slate-600'}`}>
              {fmtLength(m.t)}″
            </span>
          </button>
        );
      }))}

      {draft && draft.pts.map((q, i) => {
        const r = draft.pts[(i + 1) % draft.pts.length], L = Math.hypot(r.x - q.x, r.y - q.y);
        if (L * v.s < 46) return null;
        const m = toS({ x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 });
        return <span key={'dl' + i} className="pointer-events-none absolute whitespace-nowrap rounded-md bg-white/90 px-1.5 py-0.5 text-[13px] font-medium tabular-nums text-mint-700"
          style={{ left: m.x, top: m.y, transform: 'translate(-50%,-50%)' }}>{fmtLength(L)}″</span>;
      })}
      {draft && (() => {
        const c = toS(draft.cur);
        return (
          <div id="run-sqft" className={`pointer-events-none absolute rounded-md px-2 py-1 text-[13px] font-semibold tabular-nums text-white ${draft.ok ? 'bg-mint-600' : 'bg-red-600'}`}
            style={{ left: c.x + 18 + 120 > size.w ? c.x - 18 : c.x + 18, top: Math.max(4, c.y - 44), transform: c.x + 18 + 120 > size.w ? 'translateX(-100%)' : undefined }}>
            {draft.ok ? `${(Math.abs(polyArea(draft.pts)) / 144).toFixed(2)} sq ft` : 'Crosses itself'}
          </div>
        );
      })()}

      {!d.pieces.length && !draft && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-[17px] text-slate-500">Drag to draw a counter</div>
      )}
    </div>
  );
}
