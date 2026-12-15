// The piece panel: what you can do to the piece you tapped (bottom on iPhone, a card on iPad).
import { useEffect, useState } from 'react';
import { CUTOUTS, CUTOUT_KINDS, Drawing, Piece, uid } from './model';
import { areaIn, bbox, interiorAngle, localCenter, rotateBy, setCornerAngle, sqft } from './geometry';
import { deletePiece, findPiece, updatePiece } from './ops';
import { IconBtn, SizeField, useAutoFocus } from './fields';
import { IBack, IClose, IPen, IPlus, IRotL, IRotR, ITrash } from './icons';
import type { Sel } from './DrawApp';

interface Props {
  d: Drawing; sel: Sel; piece: Piece;
  commit: (d: Drawing) => void;
  select: (s: Sel) => void;
}

const btn = 'flex h-11 items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3.5 text-[14px] font-medium text-slate-700 active:bg-slate-50';

export function Panel({ d, sel, piece: p, commit, select }: Props) {
  const [view, setView] = useState<'main' | 'cut' | 'rotate'>('main');
  const [naming, setNaming] = useState(false);
  useEffect(() => { setView('main'); setNaming(false); }, [p.id]);
  const edit = (fn: (q: Piece) => Piece | null) => commit(updatePiece(d, p.id, fn));
  const close = () => select({ piece: null });
  const cut = sel.cutout ? p.cutouts.find(c => c.id === sel.cutout) : undefined;
  const corner = sel.corner != null && sel.corner < p.pts.length ? sel.corner : null;

  // ----- a cutout -----
  if (cut) {
    const b = bbox(p.pts), k = CUTOUTS[cut.kind];
    const setC = (patch: Partial<typeof cut>) => edit(q => ({ ...q, cutouts: q.cutouts.map(c => (c.id === cut.id ? { ...c, ...patch } : c)) }));
    return (
      <Shell title={k.label} back={() => select({ piece: p.id })} onClose={close}
        extra={<IconBtn label="Delete cutout" id="pp-cut-delete" danger onClick={() => { commit(updatePiece(d, p.id, q => ({ ...q, cutouts: q.cutouts.filter(c => c.id !== cut.id) }))); select({ piece: p.id }); }}><ITrash /></IconBtn>}>
        <Row>
          <SizeField id="cut-w" label="W" value={cut.w} onCommit={w => setC(k.round === 'circle' ? { w, h: w } : { w })} />
          {k.round !== 'circle' && <SizeField id="cut-h" label="D" value={cut.h} onCommit={h => setC({ h })} />}
        </Row>
        <Row>
          <SizeField id="cut-x" label="From left" value={cut.x - b.minX} min={0} onCommit={x => setC({ x: b.minX + x })} />
          <SizeField id="cut-y" label="From back" value={cut.y - b.minY} min={0} onCommit={y => setC({ y: b.minY + y })} />
        </Row>
      </Shell>
    );
  }

  // ----- a corner's angle -----
  if (corner != null) {
    const a = interiorAngle(p.pts, corner);
    return (
      <Shell title="Corner" back={() => select({ piece: p.id })} onClose={close}>
        <Row>
          <SizeField id="corner-angle" label="Angle" unit="°" value={a} min={10} max={350}
            onCommit={v => { const np = setCornerAngle(p, corner, v); if (np) commit(updatePiece(d, p.id, () => np)); }} />
        </Row>
      </Shell>
    );
  }

  // ----- add a cutout -----
  if (view === 'cut') {
    return (
      <Shell title="Cutout" back={() => setView('main')} onClose={close}>
        <div className="grid grid-cols-4 gap-2">
          {CUTOUT_KINDS.map(kind => (
            <button key={kind} type="button" id={`add-${kind}`} className={`${btn} px-1 text-[13px]`}
              onClick={() => {
                const k = CUTOUTS[kind], c = localCenter(p), id = uid('c');
                commit(updatePiece(d, p.id, q => ({ ...q, cutouts: [...q.cutouts, { id, kind, x: c.x, y: c.y, w: k.w, h: k.h }] })));
                select({ piece: p.id, cutout: id });
              }}>{CUTOUTS[kind].label}</button>
          ))}
        </div>
      </Shell>
    );
  }

  // ----- rotate -----
  if (view === 'rotate') {
    const shown = ((p.rot % 360) + 360) % 360;
    return (
      <Shell title="Rotate" back={() => setView('main')} onClose={close}>
        <Row>
          <IconBtn label="Rotate left 90°" id="rot-left" className="border border-line bg-white" onClick={() => edit(q => rotateBy(q, -90))}><IRotL /></IconBtn>
          <SizeField id="rot-angle" label="" unit="°" value={shown} min={-360} max={360}
            onCommit={v => edit(q => rotateBy(q, v - q.rot))} />
          <IconBtn label="Rotate right 90°" id="rot-right" className="border border-line bg-white" onClick={() => edit(q => rotateBy(q, 90))}><IRotR /></IconBtn>
          <div className="flex gap-1.5">
            {[45, 90].map(a => <button key={a} type="button" className={btn} onClick={() => edit(q => rotateBy(q, a - (((q.rot % 360) + 360) % 360)))}>{a}°</button>)}
          </div>
        </Row>
      </Shell>
    );
  }

  // ----- main -----
  const title = naming
    ? <NameInput value={p.name} onDone={name => { setNaming(false); if (name.trim() && name !== p.name) edit(q => ({ ...q, name: name.trim() })); }} />
    : <button type="button" id="pp-name" onClick={() => setNaming(true)} className="flex h-11 min-w-0 items-center gap-1.5 text-left text-[16px] font-semibold text-ink">
        <span className="truncate">{p.name}</span><span className="text-slate-400"><IPen /></span>
      </button>;
  return (
    <Shell title={title} onClose={close}
      sub={<span id="pp-sqft" className="shrink-0 text-[14px] tabular-nums text-slate-500">{sqft(areaIn(p)).toFixed(2)} sq ft</span>}
      extra={<IconBtn label="Delete" id="pp-delete" danger onClick={() => { commit(deletePiece(d, p.id)); close(); }}><ITrash /></IconBtn>}>
      <Row>
        <button type="button" id="pp-cutout" className={btn} onClick={() => setView('cut')}><IPlus />Cutout</button>
        {p.attach
          ? <SizeField id="pp-height" label="Height" value={p.h ?? 4} min={0.5} max={120} onCommit={h => edit(q => ({ ...q, h }))} />
          : <button type="button" id="pp-rotate" className={btn} onClick={() => setView('rotate')}><IRotR />Rotate</button>}
      </Row>
    </Shell>
  );
}

function Shell({ title, sub, back, onClose, extra, children }: { title: React.ReactNode; sub?: React.ReactNode; back?: () => void; onClose: () => void; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div id="piece-panel" className="flex flex-col gap-2 p-3 pt-1.5">
      <div className="flex min-h-[44px] items-center gap-1">
        {back && <IconBtn label="Back" id="pp-back" onClick={back} className="-ml-2"><IBack /></IconBtn>}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {typeof title === 'string' ? <span className="truncate text-[16px] font-semibold text-ink">{title}</span> : title}
          {sub}
        </div>
        {extra}
        <IconBtn label="Close" id="pp-close" onClick={onClose} className="-mr-2"><IClose /></IconBtn>
      </div>
      {children}
    </div>
  );
}

const Row = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center gap-2">{children}</div>;

function NameInput({ value, onDone }: { value: string; onDone: (v: string) => void }) {
  const [v, setV] = useState(value);
  const r = useAutoFocus<HTMLInputElement>();
  return (
    <input ref={r} id="pp-name-input" value={v} onChange={e => setV(e.target.value)} maxLength={40} aria-label="Name"
      onBlur={() => onDone(v)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') onDone(value); }}
      className="h-11 min-w-0 flex-1 rounded-lg border border-mint-500 px-2.5 text-[16px] font-semibold text-ink outline-none" />
  );
}

export const usePiece = (d: Drawing, sel: Sel) => findPiece(d, sel.piece);
