// The drawing surface: SVG pieces in a pan/zoom view, with HTML buttons on top for sizes,
// handles and corners. Every gesture is handled here and turned into edits.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CUTOUTS, Drawing, EDGE_TYPES, Piece, Pt, ROLE_COLOR, ROLE_FILL } from './model';
import { RunState, finishRun, runPiece, startRun, stepRun } from './run';
import {
  alongEdge, bbox, chord, edgePath, edgeVec, fmtLength, mul, outlinePath, outward, polyArea, pushEdge, rad, rotV, snapBox, snapTo,
  sub, add, toLocal, toWorld, unit, worldBox, dot,
} from './geometry';
import { addPiece, findPiece, movePiece, nextName, setEdgeType, toggleAttach, updatePiece } from './ops';
import type { Mode, Sel, Tools, View } from './DrawApp';

const EDGE_COLOR = Object.fromEntries(EDGE_TYPES.map(e => [e.v, e.color])) as Record<string, string>;
const half = (n: number) => Math.round(n * 2) / 2;

type Target = { k: string; id: string; i: number };
type G =
  | { k: 'pan'; sx: number; sy: number; v0: View }
  | { k: 'run'; st: RunState }
  | { k: 'move'; id: string; base: Drawing; w0: Pt; sx: number; sy: number; moved: boolean }
  | { k: 'handle'; id: string; i: number; base: Drawing; w0: Pt }
  | { k: 'cut'; id: string; cid: string; base: Drawing; w0: Pt; c0: Pt; sx: number; sy: number; moved: boolean }
  | { k: 'tap'; t: Target; sx: number; sy: number; w: Pt; then: 'pan' | 'move' | 'none'; v0: View; base: Drawing }
  | { k: 'pinch'; d0: number; m0: Pt; v0: View };

export interface CanvasProps {
  d: Drawing; mode: Mode; sel: Sel; view: View; tools: Tools;
  setView: (v: View) => void;
  live: (d: Drawing) => void;
  commit: (d: Drawing, base?: Drawing) => void;
  select: (s: Sel) => void;
  editSize: (id: string, i: number, at: Pt) => void;
  onSize: (w: number, h: number) => void;
}

/** How far a ray from `o` along `dir` travels before leaving the polygon (its thickness there). */
function thickness(pts: Pt[], o: Pt, dir: Pt) {
  let best = Infinity;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length], e = sub(b, a), den = dir.x * e.y - dir.y * e.x;
    if (Math.abs(den) < 1e-9) continue;
    const w = sub(a, o), t = (w.x * e.y - w.y * e.x) / den, u = (w.x * dir.y - w.y * dir.x) / den;
    if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t);
  }
  return isFinite(best) ? best : 0;
}

export function Canvas(props: CanvasProps) {
  const { d, mode, sel, view: v } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const P = useRef(props); P.current = props;
  const g = useRef<G | null>(null);
  const ptrs = useRef(new Map<number, Pt>());
  const [draft, setDraft] = useState<{ pts: Pt[]; ok: boolean; corners: Pt[]; cur: Pt } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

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

  const down = (e: React.PointerEvent) => {
    const el = wrap.current!;
    if ((e.target as HTMLElement).closest('[data-ui]')) return; // floating buttons handle themselves
    const q = at(e);
    ptrs.current.set(e.pointerId, q);
    try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const { d, mode, view } = P.current;
    if (ptrs.current.size === 2) {
      const cur = g.current;
      if (cur && 'base' in cur) P.current.live(cur.base);
      setDraft(null);
      const [a, b] = [...ptrs.current.values()];
      g.current = { k: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: view };
      return;
    }
    if (ptrs.current.size > 2) return;
    if (e.button === 1 || e.button === 2) { g.current = { k: 'pan', sx: q.x, sy: q.y, v0: view }; return; }
    let el2 = (e.target as Element).closest('[data-k]') as HTMLElement | SVGElement | null;
    // A corner dot only owns the touch near the corner itself; further out, the side beneath it wins
    // (on a short side the two 44px dots would otherwise cover the whole side).
    if (el2?.dataset.k === 'corner') {
      const r = el2.getBoundingClientRect();
      if (Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) > 14) {
        const under = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('[data-k]') as HTMLElement | SVGElement | null)
          .find(x => x && x.dataset.k !== 'corner' && x.dataset.k !== 'label');
        if (under) el2 = under;
      }
    }
    // A size label that overlaps its own side: within the side's grab band, the side wins.
    if (el2?.dataset.k === 'label') {
      const id = el2.dataset.id;
      const side = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('[data-k]') as HTMLElement | SVGElement | null)
        .find(x => x && x.dataset.k === 'edge' && x.dataset.id === id);
      if (side) el2 = side;
    }
    const t: Target | null = el2 ? { k: el2.dataset.k!, id: el2.dataset.id!, i: +(el2.dataset.i ?? -1) } : null;
    const w = toW(q);
    const tap = (then: 'pan' | 'move' | 'none'): G => ({ k: 'tap', t: t!, sx: q.x, sy: q.y, w, then, v0: view, base: d });
    if (mode === 'draw') {
      if (t?.k === 'label' || t?.k === 'corner') { g.current = tap(t.k === 'label' ? 'move' : 'none'); return; }
      if (t?.k === 'cut') {
        const p = findPiece(d, t.id), c = p?.cutouts.find(c => c.id === el2!.dataset.cid);
        if (p && c) { P.current.select({ piece: p.id, cutout: c.id }); g.current = { k: 'cut', id: p.id, cid: c.id, base: d, w0: w, c0: { x: c.x, y: c.y }, sx: q.x, sy: q.y, moved: false }; return; }
      }
      if (t?.k === 'piece' || t?.k === 'edge') {
        if (P.current.sel.piece !== t.id || P.current.sel.cutout != null || P.current.sel.corner != null) P.current.select({ piece: t.id });
        // Grab a side to push it in or out; grab inside to move the piece.
        g.current = t.k === 'edge' ? { k: 'handle', id: t.id, i: t.i, base: d, w0: w } : { k: 'move', id: t.id, base: d, w0: w, sx: q.x, sy: q.y, moved: false };
        return;
      }
      g.current = { k: 'run', st: startRun(snapW(w)) };
      return;
    }
    if (t && (t.k === 'edge' || t.k === 'corner')) { g.current = tap('pan'); return; }
    g.current = { k: 'pan', sx: q.x, sy: q.y, v0: view };
  };

  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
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
      if (cur.then === 'pan') g.current = { k: 'pan', sx: cur.sx, sy: cur.sy, v0: cur.v0 };
      else if (cur.then === 'move') g.current = { k: 'move', id: cur.t.id, base: cur.base, w0: cur.w, sx: cur.sx, sy: cur.sy, moved: false }; else { g.current = null; return; }
      move(e); return;
    }
    const w = toW(q);
    if (cur.k === 'run') {
      const r = stepRun(cur.st, w, P.current.tools.depth);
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
      P.current.live(updatePiece(cur.base, cur.id, q => {
        const np = pushEdge(q, cur.i, by);
        return polyArea(np.pts) > 0 && np.pts.every((_, k) => chord(np, k) >= 1) ? np : q;
      }));
      return;
    }
    if (cur.k === 'cut') {
      if (!cur.moved && Math.hypot(q.x - cur.sx, q.y - cur.sy) < 5) return;
      cur.moved = true;
      const p = findPiece(cur.base, cur.id);
      if (!p) return;
      const dl = rotV(sub(w, cur.w0), -rad(p.rot)), b = bbox(p.pts);
      const x = Math.min(b.maxX, Math.max(b.minX, Math.round((cur.c0.x + dl.x) * 4) / 4));
      const y = Math.min(b.maxY, Math.max(b.minY, Math.round((cur.c0.y + dl.y) * 4) / 4));
      P.current.live(updatePiece(cur.base, cur.id, q => ({ ...q, cutouts: q.cutouts.map(c => (c.id === cur.cid ? { ...c, x, y } : c)) })));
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
    const { d, tools, mode } = P.current;
    if (cur.k === 'run') {
      setDraft(null);
      const pts = finishRun(cur.st, tools.depth);
      if (!pts) { P.current.select({ piece: null }); return; }
      const p = runPiece(pts, nextName(d));
      P.current.commit(addPiece(d, p));
      P.current.select({ piece: p.id });
      return;
    }
    if (cur.k === 'move' || cur.k === 'handle' || cur.k === 'cut') {
      if (d !== cur.base) P.current.commit(d, cur.base);
      return;
    }
    if (cur.k !== 'tap') return;
    const { t } = cur, p = findPiece(d, t.id);
    if (!p) return;
    if (t.k === 'label') { P.current.editSize(t.id, t.i, { x: cur.sx, y: cur.sy }); return; }
    if (t.k === 'corner') {
      if (mode === 'draw') { P.current.select({ piece: t.id, corner: t.i }); return; }
      if (mode === 'curves') {
        const r = p.radii[t.i] === tools.radius ? 0 : tools.radius;
        P.current.commit(updatePiece(d, t.id, q => ({ ...q, radii: q.radii.map((x, k) => (k === t.i ? r : x)), edges: q.edges.map((e2, k) => (r && (k === t.i || k === (t.i - 1 + q.pts.length) % q.pts.length) ? { ...e2, arch: 0 } : e2)) })));
      }
      return;
    }
    if (t.k !== 'edge') return;
    if (mode === 'edges') {
      const et = tools.edge;
      if (et === 'backsplash' || et === 'waterfall') P.current.commit(toggleAttach(d, t.id, t.i, et, et === 'backsplash' ? tools.splashH : tools.fallH));
      else P.current.commit(setEdgeType(d, t.id, t.i, et));
    } else if (mode === 'curves' && tools.curve === 'arch') {
      const h = tools.archDir === 'out' ? tools.archH : -tools.archH;
      const N = p.pts.length;
      P.current.commit(updatePiece(d, t.id, q => ({
        ...q, edges: q.edges.map((e2, k) => (k === t.i ? { ...e2, arch: e2.arch === h ? 0 : Math.max(-chord(q, k) / 2, Math.min(chord(q, k) / 2, h)), bumps: [] } : e2)),
        radii: q.radii.map((r, k) => (k === t.i || k === (t.i + 1) % N ? 0 : r)),
      })));
    } else if (mode === 'bumps') {
      const along = alongEdge(p, t.i, toLocal(p, cur.w)), e2 = p.edges[t.i];
      const hit = e2.bumps.findIndex(b => Math.abs(b.at - along) <= b.len / 2);
      const bumps = hit >= 0 ? e2.bumps.filter((_, k) => k !== hit) : [...e2.bumps, { at: half(along), len: tools.bumpLen, depth: tools.bumpDepth, dir: tools.bumpDir }];
      P.current.commit(updatePiece(d, t.id, q => ({ ...q, edges: q.edges.map((x, k) => (k === t.i ? { ...x, arch: 0, bumps } : x)) })));
    }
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
  const selP = findPiece(d, sel.piece);
  const grid = v.s * 12;
  const bg: CSSProperties = {
    backgroundColor: '#F8FAFC',
    backgroundImage: grid >= 14 ? 'linear-gradient(#E2E8F0 1px, transparent 1px), linear-gradient(90deg, #E2E8F0 1px, transparent 1px)' : 'none',
    backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${v.ox}px ${v.oy}px`,
  };
  const S = (p: Piece, q: Pt) => toS(toWorld(p, q));

  return (
    <div ref={wrap} className="absolute inset-0 touch-none select-none overflow-hidden" style={bg} id="canvas"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={e => e.preventDefault()}>
      <svg width={size.w} height={size.h} className="absolute inset-0 block">
        <g transform={`translate(${v.ox} ${v.oy}) scale(${v.s})`}>
          {d.pieces.map(p => {
            const on = p.id === sel.piece, tint = p.role === 'counter' ? '#10B981' : ROLE_COLOR[p.role];
            return (
              <g key={p.id} transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`} data-k="piece" data-id={p.id}>
                <path d={outlinePath(p)} fill={on ? (p.role === 'counter' ? '#D1FAE5' : ROLE_FILL[p.role]) : ROLE_FILL[p.role]} fillRule="evenodd"
                  stroke={mode === 'draw' ? (on ? '#059669' : tint === '#10B981' ? '#334155' : tint) : '#CBD5E1'} strokeWidth={(on ? 2.5 : 1.5) * px} data-k="piece" data-id={p.id} />
                {mode !== 'draw' && p.edges.map((e, i) => (
                  <path key={i} d={edgePath(p, i)} fill="none" stroke={EDGE_COLOR[e.type]} strokeWidth={(e.type === 'wall' ? 2 : 4) * px}
                    strokeDasharray={e.type === 'wall' ? `${5 * px} ${4 * px}` : undefined} strokeLinecap="round" pointerEvents="none" />
                ))}
                {p.cutouts.map(c => {
                  const k = CUTOUTS[c.kind], cOn = on && sel.cutout === c.id;
                  const common = { fill: '#fff', stroke: cOn ? '#059669' : '#64748B', strokeWidth: (cOn ? 2.5 : 1.25) * px };
                  return (
                    <g key={c.id} data-k="cut" data-id={p.id} data-cid={c.id} pointerEvents={mode === 'draw' ? undefined : 'none'}>
                      <circle cx={c.x} cy={c.y} r={Math.max(22 * px, Math.min(c.w, c.h) / 2)} fill="transparent" />
                      {k.round ? <ellipse cx={c.x} cy={c.y} rx={c.w / 2} ry={c.h / 2} {...common} />
                        : <rect x={c.x - c.w / 2} y={c.y - c.h / 2} width={c.w} height={c.h} rx={Math.min(2, c.w / 4)} {...common} />}
                      {c.kind === 'cooktop' && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy], j) => (
                        <circle key={j} cx={c.x + sx * c.w / 4} cy={c.y + sy * c.h / 4} r={Math.min(c.w, c.h) / 6} fill="none" stroke="#94A3B8" strokeWidth={px} />
                      ))}
                      {c.kind !== 'cooktop' && !k.round && c.w > 6 && <circle cx={c.x} cy={c.y} r={0.9} fill="#94A3B8" />}
                    </g>
                  );
                })}
                {(mode !== 'draw' || !p.attach) && p.edges.map((_, i) => (
                  <path key={'h' + i} d={edgePath(p, i)} fill="none" stroke="transparent" strokeWidth={28 * px} pointerEvents="stroke"
                    data-k="edge" data-id={p.id} data-i={i} />
                ))}
              </g>
            );
          })}
          {draft && <path d={'M ' + draft.pts.map(q => `${q.x} ${q.y}`).join(' L ') + ' Z'} fill={draft.ok ? '#ECFDF5' : 'none'}
            stroke={draft.ok ? '#10B981' : '#DC2626'} strokeWidth={2 * px} strokeDasharray={`${6 * px} ${4 * px}`} />}
          {draft?.corners.map((q, k) => <circle key={k} cx={q.x} cy={q.y} r={5 * px} fill="#059669" />)}
        </g>
      </svg>

      {/* Sizes on every side (tap to type one in Draw). */}
      {d.pieces.map(p => p.pts.map((_, i) => {
        if (p.attach) return null; // its length is the counter edge's; its height is in the panel
        const c = chord(p, i);
        if (c * v.s < 46) return null;
        const u = unit(edgeVec(p.pts, i)), n = outward(u), mid = add(p.pts[i], mul(edgeVec(p.pts, i), 0.5));
        const depth = thickness(p.pts, mid, mul(n, -1));
        const inside = depth * v.s >= 92;
        const inset = p.edges[i].arch < 0 ? -p.edges[i].arch : 0;
        const pos = S(p, add(mid, mul(n, inside ? -(inset + 34 * px) : (p.edges[i].arch > 0 ? p.edges[i].arch : 0) + 20 * px)));
        const live = mode === 'draw' && p.id === sel.piece && sel.cutout == null;
        return (
          <button key={p.id + 'l' + i} type="button" data-k="label" data-id={p.id} data-i={i} tabIndex={live ? 0 : -1}
            aria-label={`Side ${fmtLength(c)} inches`}
            onClick={e => { if (e.detail === 0 && live) props.editSize(p.id, i, pos); }}
            className="absolute flex h-11 min-w-11 items-center justify-center px-0.5"
            style={{ left: pos.x, top: pos.y, transform: 'translate(-50%,-50%)', pointerEvents: live ? 'auto' : 'none' }}>
            <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[13px] font-medium leading-tight tabular-nums ${p.id === sel.piece && mode === 'draw' ? 'bg-white text-mint-700 shadow-sm ring-1 ring-mint-300' : 'bg-white/80 text-slate-600'}`}>
              {fmtLength(c)}″
            </span>
          </button>
        );
      }))}

      {/* Corner dots: angles on the selected piece in Draw; rounding in Curves. */}
      {((mode === 'draw' && selP && !selP.attach && sel.cutout == null) || mode === 'curves' && (P.current.tools.curve === 'corner')) &&
        (mode === 'draw' ? [selP!] : d.pieces).map(p => p.pts.map((q, i) => {
          const pos = S(p, q), r = p.radii[i];
          const on = mode === 'draw' ? sel.corner === i : r > 0;
          return (
            <button key={p.id + 'c' + i} type="button" data-k="corner" data-id={p.id} data-i={i} aria-label={`Corner ${i + 1}`}
              aria-pressed={on} onClick={e => { if (e.detail === 0) props.select({ piece: p.id, corner: i }); }}
              className="absolute flex h-11 w-11 items-center justify-center" style={{ left: pos.x, top: pos.y, transform: 'translate(-50%,-50%)' }}>
              <span className={`h-3 w-3 rounded-full border-2 ${on ? 'border-mint-600 bg-mint-500' : 'border-slate-500 bg-white'}`} />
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
