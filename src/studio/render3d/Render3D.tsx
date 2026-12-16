import { useEffect, useRef, useState } from 'react';
import type { Render3dData } from '../dsc/bridge';
import type { SceneHandle, SceneInput } from './scene';

/** The 3D view of the drawing's countertops. */
export function Render3D({ data, layout, stoneType, mm }: { data?: Render3dData; layout: SceneInput['layout']; stoneType: string; mm: number }) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tip, setTip] = useState(true);
  // Slabs in use (set in Layout): when they agree on thickness or stone type, follow them.
  const used = (layout?.slabs || []).filter(s => data?.parts.some(p => p.slab === s.id));
  const same = <T,>(xs: (T | undefined)[]) => (xs.length && xs.every(x => x != null && x === xs[0]) ? xs[0] : undefined);
  const thick = same(used.map(s => s.thick)) ?? mm;
  const type = same(used.map(s => s.material)) ?? stoneType;

  useEffect(() => {
    if (!data || !data.pieces.length || !box.current) return;
    let on = true;
    import('./scene').then(({ mountScene }) => {
      if (!on || !box.current) return;
      try {
        handle.current = mountScene(box.current, { data, layout, thicknessIn: thick / 25.4, stoneType: type });
        (window as unknown as { __r3d?: SceneHandle }).__r3d = handle.current;
      } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    });
    const t = setTimeout(() => setTip(false), 4500);
    return () => { on = false; clearTimeout(t); handle.current?.dispose(); handle.current = null; };
  }, [data, layout, thick, type]);

  const empty = !data || !data.pieces.length;
  return (
    <div className="absolute inset-0 select-none" style={{ background: 'radial-gradient(120% 90% at 50% 20%, #FFFFFF 0%, #EEF1F5 60%, #E2E7EE 100%)' }}>
      <div ref={box} id="r3d" className="absolute inset-0" />
      {empty && <div className="absolute inset-0 grid place-items-center p-8 text-center text-slate-500">Draw a counter first.</div>}
      {error && <div className="absolute inset-x-4 top-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">3D isn't available here: {error}</div>}
      {!empty && (
        <>
          <button type="button" id="reset-view" onClick={() => handle.current?.reset()} aria-label="Reset view"
            className="absolute bottom-3 left-3 flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-slate-800 shadow-md active:bg-mint-50"
            style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            Reset view
          </button>
          <div className={`pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-opacity duration-500 ${tip ? 'opacity-100' : 'opacity-0'}`}>
            Drag to turn · two fingers to move · pinch to zoom
          </div>
        </>
      )}
    </div>
  );
}
