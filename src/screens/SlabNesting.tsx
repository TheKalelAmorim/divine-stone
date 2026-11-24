import { useRef, useState, PointerEvent as RPE } from 'react';
import { Job, Placement, SlabImage, Settings } from '../types';
import { uid } from '../seed';
import { compressImage, putPhoto, usePhoto } from '../photos';
import { Btn, Card, Label, NumInput } from '../ui';

export function SlabNesting({ job, settings, onChange }: { job: Job; settings: Settings; onChange: (j: Job) => void }) {
  const mat = settings.materials.find(m => m.id === job.pricing.materialId) ?? settings.materials[0];
  const [active, setActive] = useState(job.slabs[0]?.id ?? null);
  const [opacity, setOpacity] = useState(0.55);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const slab = job.slabs.find(s => s.id === active) ?? job.slabs[0];

  const addSlab = () => { const s: SlabImage = { id: uid(), photoId: null, w: mat.slabW, h: mat.slabH, label: `Slab ${job.slabs.length + 1}` }; onChange({ ...job, slabs: [...job.slabs, s] }); setActive(s.id); };
  const upload = async (f?: File) => {
    if (!f || !slab) return; setErr('');
    try { const data = await compressImage(f); const id = uid(); await putPhoto(id, data); onChange({ ...job, slabs: job.slabs.map(s => s.id === slab.id ? { ...s, photoId: id } : s) }); }
    catch { setErr('That photo could not be read. Try a JPEG or PNG.'); }
  };
  const setPlacements = (placements: Placement[]) => onChange({ ...job, placements });
  const placed = new Set(job.placements.map(p => p.pieceId));

  if (!slab) return <Card className="text-center py-10">
    <p className="mb-1 font-semibold">Check vein flow and yield on the real slab</p>
    <p className="mb-4 text-sm text-slate-500">Add a slab, snap or upload its photo, then drag your pieces onto it.</p>
    <Btn kind="primary" onClick={addSlab}>Add slab ({mat.slabW}″ × {mat.slabH}″)</Btn>
  </Card>;

  const onSlab = job.placements.filter(p => p.slabId === slab.id);
  const usedSqIn = onSlab.reduce((a, pl) => { const pc = job.pieces.find(x => x.id === pl.pieceId); return a + (pc ? pc.w * pc.d : 0); }, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap gap-2">
          {job.slabs.map(s => <button key={s.id} onClick={() => setActive(s.id)} className={`rounded-xl px-3 py-2 text-sm font-medium ${s.id === slab.id ? 'bg-mint-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{s.label}</button>)}
          <Btn onClick={addSlab}>+ Slab</Btn>
        </div>
        <SlabCanvas job={job} slab={slab} opacity={opacity} onMove={setPlacements} />
        <div className="flex flex-wrap items-center gap-3">
          <input ref={file} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => upload(e.target.files?.[0])} />
          <Btn kind="primary" onClick={() => file.current?.click()}>{slab.photoId ? 'Replace slab photo' : 'Snap / upload slab photo'}</Btn>
          <label className="flex items-center gap-2 text-sm text-slate-600">Piece opacity
            <input id="nest-opacity" type="range" min={0.15} max={0.95} step={0.05} value={opacity} onChange={e => setOpacity(+e.target.value)} className="accent-mint-600" /></label>
        </div>
        {err && <p className="text-sm text-red-700">{err}</p>}
      </div>
      <div className="space-y-4">
        <Card className="space-y-3">
          <Label>{slab.label} size</Label>
          <div className="grid grid-cols-2 gap-2">
            <NumInput value={slab.w} suffix="in" onChange={w => onChange({ ...job, slabs: job.slabs.map(s => s.id === slab.id ? { ...s, w } : s) })} />
            <NumInput value={slab.h} suffix="in" onChange={h => onChange({ ...job, slabs: job.slabs.map(s => s.id === slab.id ? { ...s, h } : s) })} />
          </div>
          <div className="flex justify-between text-sm"><span className="text-slate-500">Yield on this slab</span><span className="font-semibold tabular-nums">{((usedSqIn / (slab.w * slab.h)) * 100).toFixed(0)}%</span></div>
        </Card>
        <Card>
          <Label>Pieces</Label>
          <div className="space-y-2">
            {job.pieces.map(pc => {
              const pl = job.placements.find(p => p.pieceId === pc.id);
              return <div key={pc.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{pc.name} <span className="text-slate-400 tabular-nums">{pc.w}×{pc.d}</span></span>
                {pl ? <span className="flex shrink-0 gap-1">
                  {pl.slabId === slab.id && <button className="rounded-lg bg-slate-100 px-2 py-1" onClick={() => setPlacements(job.placements.map(p => p.pieceId === pc.id ? { ...p, rot: p.rot ? 0 : 90 } : p))}>Rotate</button>}
                  <button className="rounded-lg bg-slate-100 px-2 py-1" onClick={() => setPlacements(job.placements.filter(p => p.pieceId !== pc.id))}>{pl.slabId === slab.id ? 'Remove' : job.slabs.find(s => s.id === pl.slabId)?.label}</button></span>
                  : <button className="shrink-0 rounded-lg bg-mint-50 px-2 py-1 font-medium text-mint-700" onClick={() => setPlacements([...job.placements, { pieceId: pc.id, slabId: slab.id, x: 2, y: 2, rot: pc.w > slab.w ? 90 : 0 }])}>Place</button>}
              </div>;
            })}
          </div>
          {placed.size === job.pieces.length && job.pieces.length > 0 && <p className="mt-3 text-sm text-mint-700">All pieces placed on {new Set(job.placements.map(p => p.slabId)).size} slab(s).</p>}
          <Btn className="mt-3 w-full" onClick={() => onChange({ ...job, pricing: { ...job.pricing, slabOverride: job.slabs.length } })}>Use {job.slabs.length} slab{job.slabs.length === 1 ? '' : 's'} in pricing</Btn>
        </Card>
      </div>
    </div>
  );
}

function SlabCanvas({ job, slab, opacity, onMove }: { job: Job; slab: SlabImage; opacity: number; onMove: (p: Placement[]) => void }) {
  const src = usePhoto(slab.photoId);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [live, setLive] = useState<Placement[] | null>(null);
  const list = live ?? job.placements;
  const pt = (e: RPE) => { const s = svg.current!; const p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(s.getScreenCTM()!.inverse()); };
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-slate-800 touch-none select-none">
      <svg ref={svg} viewBox={`-4 -4 ${slab.w + 8} ${slab.h + 8}`} className="block w-full"
        onPointerMove={e => { const d = drag.current; if (!d) return; const p = pt(e);
          setLive(job.placements.map(pl => pl.pieceId === d.id ? { ...pl, x: Math.round((d.ox + p.x - d.sx) * 2) / 2, y: Math.round((d.oy + p.y - d.sy) * 2) / 2 } : pl)); }}
        onPointerUp={() => { drag.current = null; if (live) onMove(live); setLive(null); }} onPointerCancel={() => { drag.current = null; setLive(null); }}>
        {src ? <image href={src} x={0} y={0} width={slab.w} height={slab.h} preserveAspectRatio="none" />
          : <><rect x={0} y={0} width={slab.w} height={slab.h} fill="#E7E5E4" /><text x={slab.w / 2} y={slab.h / 2} textAnchor="middle" fontSize={4} fill="#78716C">No photo yet</text></>}
        <rect x={0} y={0} width={slab.w} height={slab.h} fill="none" stroke="#fff" strokeWidth={0.4} />
        {list.filter(p => p.slabId === slab.id).map(pl => {
          const pc = job.pieces.find(x => x.id === pl.pieceId); if (!pc) return null;
          const w = pl.rot ? pc.d : pc.w, h = pl.rot ? pc.w : pc.d;
          const out = pl.x < 0 || pl.y < 0 || pl.x + w > slab.w || pl.y + h > slab.h;
          return <g key={pl.pieceId} onPointerDown={e => { e.stopPropagation(); const p = pt(e); drag.current = { id: pl.pieceId, sx: p.x, sy: p.y, ox: pl.x, oy: pl.y }; svg.current!.setPointerCapture(e.pointerId); }}>
            <rect x={pl.x} y={pl.y} width={w} height={h} fill={out ? '#FCA5A5' : '#6EE7B7'} fillOpacity={opacity} stroke={out ? '#DC2626' : '#047857'} strokeWidth={0.5} />
            <text x={pl.x + w / 2} y={pl.y + h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={3.2} fill="#022C22" fontWeight={600} pointerEvents="none">{pc.name}</text>
          </g>;
        })}
      </svg>
    </div>
  );
}
