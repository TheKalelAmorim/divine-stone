import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Job, Settings, THICKNESS_LABEL, jobThickness } from '../types';
import type { SceneHandle, SceneInput } from './scene';

/** The client-facing 3D view of a job's countertops. No prices, margins or costs here. */
export function Render3D({ job, settings }: { job: Job; settings: Settings }) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tip, setTip] = useState(true);
  const mat = settings.materials.find(m => m.id === job.pricing.materialId) ?? settings.materials[0];
  const data = job.dsc?.render3d;
  const layout = (job.dsc?.state as { layout?: SceneInput['layout'] } | undefined)?.layout ?? null;
  // The slabs in use (set up in Layout's + Slab sheet): when they all agree on thickness or stone
  // type, the 3D view follows them; otherwise the job's own pick.
  const used = (layout?.slabs || []).filter(s => data?.parts.some(p => p.slab === s.id));
  const same = <T,>(xs: (T | undefined)[]) => (xs.length && xs.every(x => x != null && x === xs[0]) ? xs[0] : undefined);
  const slabMm = same(used.map(s => s.thick));
  const slabType = same(used.map(s => s.material));
  const mm = slabMm ?? (mat ? jobThickness(mat, job.pricing.thicknessMm) : 30);
  const stoneType = slabType ?? mat?.type ?? 'Quartz';

  // fill the screen below the step bar (nothing else scrolls)
  const [height, setHeight] = useState(500);
  useLayoutEffect(() => {
    const fit = () => { const el = box.current; if (!el) return; const h = Math.max(240, Math.round(window.innerHeight - el.getBoundingClientRect().top)); setHeight(p => (p === h ? p : h)); };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    if (!data || !box.current) return;
    let live = true;
    import('./scene').then(({ mountScene }) => {
      if (!live || !box.current) return;
      try {
        handle.current = mountScene(box.current, { data, layout, thicknessIn: mm / 25.4, stoneType });
        (window as unknown as { __r3d?: SceneHandle }).__r3d = handle.current;   // for checks
      } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    });
    const t = setTimeout(() => setTip(false), 4500);
    return () => { live = false; clearTimeout(t); handle.current?.dispose(); handle.current = null; };
  }, [job.id, data, layout, mm, stoneType]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="bleed relative select-none" style={{ height, background: 'radial-gradient(120% 90% at 50% 20%, #FFFFFF 0%, #EEF1F5 60%, #E2E7EE 100%)' }}>
      <div ref={box} className="absolute inset-0" />
      {!data && (
        <div className="absolute inset-0 grid place-items-center p-8 text-center text-slate-500">
          Open the drawing once (Draw step) so the 3D view has the latest pieces.
        </div>
      )}
      {error && <div className="absolute inset-x-4 top-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">3D isn't available on this device: {error}</div>}
      {data && (
        <>
          <div className="pointer-events-none absolute left-3 top-3 rounded-full border border-line bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm">
            {mat?.name} · {stoneType} · {THICKNESS_LABEL[mm as keyof typeof THICKNESS_LABEL] ?? `${mm} mm`}
          </div>
          <button onClick={() => handle.current?.reset()} aria-label="Reset view"
            className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-2xl border border-line bg-white px-3 text-sm font-semibold text-slate-800 shadow-md active:bg-mint-50"
            style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            Reset view
          </button>
          <div className={`pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-opacity duration-500 ${tip ? 'opacity-100' : 'opacity-0'}`}
            style={{ marginTop: 34 }}>
            Drag to turn · two fingers to move · pinch to zoom
          </div>
        </>
      )}
    </div>
  );
}
