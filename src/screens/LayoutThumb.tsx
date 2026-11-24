// A small, clean picture of a job's countertop drawing for job cards.
interface Pt { x: number; y: number }
interface DscPiece { pts?: Pt[]; cutouts?: Pt[] }

export function LayoutThumb({ state, className = '' }: { state: unknown; className?: string }) {
  const pieces = ((state as { pieces?: DscPiece[] } | null)?.pieces ?? []).filter(p => p.pts && p.pts.length > 2);
  if (!pieces.length) {
    return <div className={`grid place-items-center rounded-xl bg-slate-50 text-xs text-slate-400 ${className}`}>No drawing yet</div>;
  }
  const all = pieces.flatMap(p => p.pts!);
  const minX = Math.min(...all.map(p => p.x)), maxX = Math.max(...all.map(p => p.x));
  const minY = Math.min(...all.map(p => p.y)), maxY = Math.max(...all.map(p => p.y));
  const pad = Math.max(maxX - minX, maxY - minY) * 0.06 + 2;
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  const sw = Math.max(maxX - minX, maxY - minY) / 120;
  return (
    <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" className={`rounded-xl bg-slate-50 ${className}`} role="img" aria-label="Countertop layout">
      {pieces.map((p, i) => (
        <polygon key={i} points={p.pts!.map(q => `${q.x},${q.y}`).join(' ')} fill="#ECFDF5" stroke="#047857" strokeWidth={sw} strokeLinejoin="round" />
      ))}
      {pieces.flatMap((p, i) => (p.cutouts ?? []).map((c, j) => <circle key={`${i}-${j}`} cx={c.x} cy={c.y} r={sw * 2.2} fill="#047857" />))}
    </svg>
  );
}
