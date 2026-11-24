import { useEffect, useRef, useState, PointerEvent as RPE } from 'react';
import { Job, Piece, Side, EdgeProfile, EDGE_LABELS, CutoutType, CUTOUT_LABELS, CUTOUT_SIZE, FINISHED_EDGES } from '../types';
import { takeoff, rotatePiece } from '../geometry';
import { piece, uid } from '../seed';
import { NumInput, Segmented, Btn, Card, Label } from '../ui';

export const EDGE_COLOR: Record<EdgeProfile, string> = { none: '#94A3B8', flat_polish: '#059669', eased: '#0284C7', bevel: '#7C3AED', bullnose: '#D97706', ogee: '#DB2777', mitered: '#DC2626' };
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const snap = (n: number) => Math.round(n * 2) / 2;
type Sel = { pieceId: string; side?: Side; cutoutId?: string } | null;
type Drag = { mode: 'piece' | 'cutout' | 'pan'; id?: string; cid?: string; sx: number; sy: number; cx: number; cy: number; ox: number; oy: number; moved: boolean; onTap?: () => void };

export function sideCoords(p: Piece, s: Side) {
  const { x, y, w, d } = p;
  return s === 'top' ? [x, y, x + w, y] : s === 'right' ? [x + w, y, x + w, y + d] : s === 'bottom' ? [x, y + d, x + w, y + d] : [x, y, x, y + d];
}

export function CutoutShape({ type, cx, cy, px, vertical = false }: { type: CutoutType; cx: number; cy: number; px: number; vertical?: boolean }) {
  // Cutouts run along the counter: on a vertical run (depth > width) they turn 90°.
  const [w, h] = vertical ? [...CUTOUT_SIZE[type]].reverse() : CUTOUT_SIZE[type];
  const st = { fill: '#F8FAFC', stroke: '#334155', strokeWidth: 1.2 * px };
  if (type === 'faucet') return <circle cx={cx} cy={cy} r={Math.max(0.9, 4 * px)} {...st} />;
  if (type === 'outlet') return <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} {...st} />;
  if (type === 'cooktop') return <g><rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={1} {...st} />
    {[[-7, -4.5], [7, -4.5], [-7, 4.5], [7, 4.5]].map(([a, b]) => (vertical ? [b, a] : [a, b])).map(([dx, dy], i) => <circle key={i} cx={cx + dx} cy={cy + dy} r={3.2} fill="none" stroke="#334155" strokeWidth={px} />)}</g>;
  return <g><rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={type === 'farmhouse' ? 1 : 3} {...st} strokeDasharray={type === 'undermount' ? `${4 * px} ${3 * px}` : undefined} />
    <circle cx={cx} cy={cy} r={1} fill="#334155" /></g>;
}

export function LayoutEditor({ job, onChange }: { job: Job; onChange: (p: Piece[]) => void }) {
  const svgRef = useRef<SVGSVGElement>(null); const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 420 });
  const [view, setView] = useState({ x: -20, y: -20, w: 240 });
  const [draft, setDraft] = useState<Piece[] | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const drag = useRef<Drag | null>(null);
  const pieces = draft ?? job.pieces;
  const px = view.w / size.w; // inches per screen pixel
  const vh = view.w * (size.h / size.w);

  useEffect(() => {
    const el = boxRef.current!; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const fit = (list = pieces) => {
    if (!list.length) return setView({ x: -20, y: -20, w: 200 });
    const minX = Math.min(...list.map(p => p.x)), minY = Math.min(...list.map(p => p.y));
    const maxX = Math.max(...list.map(p => p.x + p.w)), maxY = Math.max(...list.map(p => p.y + p.d));
    const pad = 18, bw = maxX - minX + pad * 2, bh = maxY - minY + pad * 2;
    const w = Math.max(bw, bh * (size.w / size.h));
    setView({ x: minX - pad - (w - bw) / 2, y: minY - pad - (w * size.h / size.w - bh) / 2, w });
  };
  useEffect(() => { fit(); }, [size.w, size.h, job.id]); // eslint-disable-line

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!; const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM()!.inverse());
  };
  const start = (e: RPE, d: Omit<Drag, 'sx' | 'sy' | 'cx' | 'cy' | 'moved'>) => {
    e.stopPropagation(); const p = toSvg(e);
    drag.current = { ...d, sx: p.x, sy: p.y, cx: e.clientX, cy: e.clientY, moved: false };
    svgRef.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: RPE) => {
    const d = drag.current; if (!d) return;
    if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > 4) d.moved = true;
    if (!d.moved) return;
    if (d.mode === 'pan') return setView(v => ({ ...v, x: d.ox - (e.clientX - d.cx) * px, y: d.oy - (e.clientY - d.cy) * px }));
    const p = toSvg(e); const dx = p.x - d.sx, dy = p.y - d.sy;
    setDraft(job.pieces.map(pc => {
      if (pc.id !== d.id) return pc;
      if (d.mode === 'piece') return { ...pc, x: snap(d.ox + dx), y: snap(d.oy + dy) };
      return { ...pc, cutouts: pc.cutouts.map(c => c.id === d.cid ? { ...c, x: Math.min(pc.w, Math.max(0, snap(d.ox + dx))), y: Math.min(pc.d, Math.max(0, snap(d.oy + dy))) } : c) };
    }));
  };
  const end = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (!d.moved) d.onTap?.(); else if (draft) onChange(draft);
    setDraft(null);
  };

  const selPiece = pieces.find(p => p.id === sel?.pieceId);
  const update = (p: Piece) => onChange(job.pieces.map(x => x.id === p.id ? p : x));
  const nextX = () => job.pieces.length ? Math.max(...job.pieces.map(p => p.x + p.w)) + 12 : 0;
  const add = (list: Piece[]) => { const all = [...job.pieces, ...list]; onChange(all); setSel({ pieceId: list[0].id }); fit(all); };
  const zoom = (k: number) => setView(v => { const w = v.w * k; return { x: v.x + (v.w - w) / 2, y: v.y + (v.w - w) * size.h / size.w / 2, w }; });
  const t = takeoff(pieces);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => add([piece('Counter', nextX(), 0, 96, 25.5)])}>+ Straight</Btn>
          <Btn onClick={() => { const x = nextX(); add([piece('L run', x, 0, 108, 25.5, { bottom: 'eased' }), piece('L return', x, 25.5, 25.5, 72, { right: 'eased', bottom: 'eased' })]); }}>+ L-shape</Btn>
          <Btn onClick={() => add([piece('Island', nextX(), 0, 72, 36, { top: 'eased', right: 'eased', bottom: 'eased', left: 'eased' })])}>+ Island</Btn>
          <Btn onClick={() => add([piece('Backsplash', nextX(), 0, 96, 4, { top: 'flat_polish' }, 'splash')])}>+ Splash</Btn>
        </div>
        <div ref={boxRef} className="relative h-[52vh] min-h-[320px] overflow-hidden rounded-2xl border border-line bg-[#FCFDFD] touch-none select-none">
          <svg ref={svgRef} width="100%" height="100%" viewBox={`${view.x} ${view.y} ${view.w} ${vh}`}
            onPointerDown={e => start(e, { mode: 'pan', ox: view.x, oy: view.y, onTap: () => setSel(null) })}
            onPointerMove={move} onPointerUp={end} onPointerCancel={end}
            onWheel={e => zoom(e.deltaY > 0 ? 1.1 : 0.9)}>
            <defs><pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" fill="none" stroke="#E2E8F0" strokeWidth={px} /></pattern></defs>
            <rect x={view.x} y={view.y} width={view.w} height={vh} fill="url(#grid)" />
            {pieces.map(p => {
              const active = sel?.pieceId === p.id;
              return (
                <g key={p.id}>
                  <rect x={p.x} y={p.y} width={p.w} height={p.d} fill={p.kind === 'splash' ? '#E0F2F1' : active ? '#D1FAE5' : '#ECFDF5'}
                    stroke={active ? '#047857' : '#A7F3D0'} strokeWidth={px}
                    onPointerDown={e => start(e, { mode: 'piece', id: p.id, ox: p.x, oy: p.y, onTap: () => setSel({ pieceId: p.id }) })} />
                  {SIDES.map(s => {
                    const [x1, y1, x2, y2] = sideCoords(p, s); const e = p.edges[s]; const on = active && sel?.side === s;
                    return <g key={s}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={on ? '#0F172A' : EDGE_COLOR[e]} strokeWidth={(e === 'none' ? 1.5 : 4) * px * (on ? 1.6 : 1)} strokeDasharray={e === 'none' ? `${5 * px} ${4 * px}` : undefined} strokeLinecap="round" />
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={22 * px}
                        onPointerDown={ev => start(ev, { mode: 'piece', id: p.id, ox: p.x, oy: p.y, onTap: () => setSel({ pieceId: p.id, side: s }) })} />
                    </g>;
                  })}
                  {p.cutouts.map(c => (
                    <g key={c.id} opacity={sel?.cutoutId === c.id ? 0.6 : 1}
                      onPointerDown={e => start(e, { mode: 'cutout', id: p.id, cid: c.id, ox: c.x, oy: c.y, onTap: () => setSel({ pieceId: p.id, cutoutId: c.id }) })}>
                      <CutoutShape type={c.type} cx={p.x + c.x} cy={p.y + c.y} px={px} vertical={p.d > p.w} />
                    </g>
                  ))}
                  <text x={p.x + p.w / 2} y={p.y - 5 * px} fontSize={11 * px} textAnchor="middle" fill="#475569" pointerEvents="none" className="tabular-nums">{p.w}″</text>
                  <text x={p.x + p.w + 5 * px} y={p.y + p.d / 2} fontSize={11 * px} fill="#475569" pointerEvents="none" dominantBaseline="middle">{p.d}″</text>
                  {p.w / px > 70 && p.d / px > 24 && <text x={p.x + 4 * px} y={p.y + 14 * px} fontSize={11 * px} fill="#064E3B" fontWeight={600} pointerEvents="none">{p.name}</text>}
                </g>
              );
            })}
          </svg>
          <div className="absolute right-3 top-3 flex flex-col gap-1.5">
            {[['+', () => zoom(0.8)], ['−', () => zoom(1.25)], ['⤢', () => fit()]].map(([l, f]) =>
              <button key={l as string} onClick={f as () => void} className="h-10 w-10 rounded-xl border border-line bg-white text-lg font-semibold text-slate-700 shadow-sm">{l as string}</button>)}
          </div>
          {!pieces.length && <p className="pointer-events-none absolute inset-0 grid place-items-center text-slate-400">Add a piece to start the layout</p>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {(Object.keys(EDGE_COLOR) as EdgeProfile[]).map(e => <span key={e} className="flex items-center gap-1.5"><i className="inline-block h-1 w-4 rounded" style={{ background: EDGE_COLOR[e] }} />{EDGE_LABELS[e]}</span>)}
        </div>
        <p className="text-xs text-slate-500">Drag pieces and cutouts to move them (snaps to ½″). Tap an edge to set its profile. Drag empty space to pan.</p>
      </div>

      <div className="space-y-4">
        {selPiece ? <PiecePanel p={selPiece} sel={sel!} setSel={setSel} update={update}
          remove={() => { onChange(job.pieces.filter(x => x.id !== selPiece.id)); setSel(null); }}
          duplicate={() => add([{ ...selPiece, id: uid(), name: selPiece.name + ' copy', x: selPiece.x + 12, y: selPiece.y + selPiece.d + 12, cutouts: selPiece.cutouts.map(c => ({ ...c, id: uid() })) }])} />
          : <Card><p className="text-sm text-slate-500">Tap a piece to edit its size, edges and cutouts.</p></Card>}
        <TakeoffCard t={t} />
      </div>
    </div>
  );
}

function PiecePanel({ p, sel, setSel, update, remove, duplicate }: { p: Piece; sel: NonNullable<Sel>; setSel: (s: Sel) => void; update: (p: Piece) => void; remove: () => void; duplicate: () => void }) {
  if (sel.side) {
    const side = sel.side;
    return <Card>
      <Label>{p.name} · {side} edge · {side === 'top' || side === 'bottom' ? p.w : p.d}″</Label>
      <div className="grid grid-cols-2 gap-2">
        {(['none', ...FINISHED_EDGES] as EdgeProfile[]).map(e => (
          <button key={e} onClick={() => update({ ...p, edges: { ...p.edges, [side]: e } })}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm ${p.edges[side] === e ? 'border-mint-600 bg-mint-50 font-semibold' : 'border-line'}`}>
            <i className="inline-block h-1.5 w-4 shrink-0 rounded" style={{ background: EDGE_COLOR[e] }} />{EDGE_LABELS[e]}
          </button>))}
      </div>
      {p.edges[side] !== 'none' && <button className="mt-3 text-sm font-medium text-mint-700" onClick={() => {
        const e = p.edges[side]; update({ ...p, edges: Object.fromEntries(SIDES.map(s => [s, p.edges[s] === 'none' ? 'none' : e])) as Piece['edges'] });
      }}>Apply {EDGE_LABELS[p.edges[side]]} to all finished edges on this piece</button>}
      <Btn className="mt-3 w-full" onClick={() => setSel({ pieceId: p.id })}>Done</Btn>
    </Card>;
  }
  if (sel.cutoutId) {
    const c = p.cutouts.find(x => x.id === sel.cutoutId);
    if (!c) return null;
    return <Card><Label>{CUTOUT_LABELS[c.type]} on {p.name}</Label>
      <p className="mb-3 text-sm text-slate-600 tabular-nums">Centre at {c.x}″ from left, {c.y}″ from back</p>
      <div className="flex gap-2"><Btn kind="danger" onClick={() => { update({ ...p, cutouts: p.cutouts.filter(x => x.id !== c.id) }); setSel({ pieceId: p.id }); }}>Remove cutout</Btn>
        <Btn onClick={() => setSel({ pieceId: p.id })}>Done</Btn></div></Card>;
  }
  return <Card className="space-y-3">
    <input id="piece-name" value={p.name} onChange={e => update({ ...p, name: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5 font-semibold" />
    <div className="grid grid-cols-2 gap-2">
      <div><Label>Width</Label><NumInput id="piece-w" value={p.w} suffix="in" onChange={w => update({ ...p, w })} /></div>
      <div><Label>Depth</Label><NumInput id="piece-d" value={p.d} suffix="in" onChange={d => update({ ...p, d })} /></div>
    </div>
    <Segmented value={p.kind} options={[{ v: 'counter', label: 'Countertop' }, { v: 'splash', label: 'Backsplash' }]} onChange={kind => update({ ...p, kind })} />
    <div>
      <Label>Add cutout</Label>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(CUTOUT_LABELS) as CutoutType[]).map(t => (
          <button key={t} className="rounded-xl border border-line px-2 py-2 text-xs font-medium hover:border-mint-500"
            onClick={() => update({ ...p, cutouts: [...p.cutouts, { id: uid(), type: t, x: snap(p.w / 2), y: snap(t === 'faucet' || t === 'outlet' ? Math.min(3, p.d / 2) : p.d / 2) }] })}>{CUTOUT_LABELS[t]}</button>))}
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      <Btn onClick={() => update(rotatePiece(p))}>Rotate 90°</Btn>
      <Btn onClick={duplicate}>Duplicate</Btn>
      <Btn kind="danger" onClick={remove}>Delete</Btn>
    </div>
  </Card>;
}

export function TakeoffCard({ t }: { t: ReturnType<typeof takeoff> }) {
  const cut = Object.entries(t.cutouts).filter(([, n]) => n > 0);
  return <Card>
    <Label>Takeoff</Label>
    <div className="grid grid-cols-3 gap-2 text-center">
      {[['Total', t.totalSqFt], ['Counter', t.counterSqFt], ['Splash', t.splashSqFt]].map(([l, v]) =>
        <div key={l as string} className="rounded-xl bg-slate-50 py-2"><div className="font-display text-xl font-semibold tabular-nums">{(v as number).toFixed(1)}</div><div className="text-xs text-slate-500">{l} sq ft</div></div>)}
    </div>
    <div className="mt-3 divide-y divide-line text-sm">
      {FINISHED_EDGES.filter(e => t.edgeLF[e]).map(e => <div key={e} className="flex justify-between py-1.5"><span className="flex items-center gap-2"><i className="inline-block h-1 w-3 rounded" style={{ background: EDGE_COLOR[e] }} />{EDGE_LABELS[e]}</span><span className="tabular-nums">{t.edgeLF[e]!.toFixed(1)} LF</span></div>)}
      {cut.map(([k, n]) => <div key={k} className="flex justify-between py-1.5"><span>{CUTOUT_LABELS[k as CutoutType]}</span><span className="tabular-nums">× {n}</span></div>)}
    </div>
  </Card>;
}
