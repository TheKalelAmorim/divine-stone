import { MutableRefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Job } from '../types';
import { dscDocument, DscSave } from '../dsc/bridge';

export interface DscUi { canUndo: boolean; canRedo: boolean }
export type DscCmd = 'undo' | 'redo';

/** Your DSC Quoting tool, running edge to edge as this job's drawing surface. */
export function DscQuoting({ job, view, material = '', stoneType = '', thicknessMm = 0, onSave, onUi, cmdRef }: {
  job: Job; view: 'draw' | 'layout'; onSave: (d: DscSave) => void;
  /** The job's material and thickness, shown on the slab cards in Layout. */
  material?: string;
  /** The job's stone type and thickness (mm): what a new slab starts as in Layout's + Slab sheet. */
  stoneType?: string; thicknessMm?: number;
  /** Optional: undo/redo state out, and a way to send undo/redo in (the tool also has its own buttons). */
  onUi?: (ui: DscUi) => void; cmdRef?: MutableRefObject<(cmd: DscCmd) => void>;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // Which screen of the tool to show: the drawing (Draw tab) or Slabs & layout (Layout tab).
  const viewRef = useRef(view);
  viewRef.current = view;
  const matRef = useRef({ material, stoneType, thicknessMm });
  matRef.current = { material, stoneType, thicknessMm };
  const showView = () => {
    const w = frame.current?.contentWindow; if (!w) return;
    w.postMessage({ type: 'dsc-cmd', cmd: 'material', label: matRef.current.material, stoneType: matRef.current.stoneType, mm: matRef.current.thicknessMm }, '*');
    w.postMessage({ type: 'dsc-cmd', cmd: 'view', view: viewRef.current }, '*');
  };
  useEffect(showView, [view, material, stoneType, thicknessMm]);
  const cb = useRef({ onSave, onUi });
  cb.current = { onSave, onUi };
  // Built once per job: rebuilding would reload the tool and drop undo history.
  const doc = useMemo(() => dscDocument(job.id, job.dsc?.state ?? null), [job.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fill the screen from the top of the frame to the bottom of the screen, so nothing scrolls
  // but the tool itself (a finger on the drawing can't scroll the page). The tool keeps its
  // own bottom toolbar clear of the iPhone home bar.
  const [height, setHeight] = useState(500);
  useLayoutEffect(() => {
    const fit = () => {
      const el = frame.current; if (!el) return;
      const bottom = window.innerHeight;
      const h = Math.max(200, Math.round(bottom - el.getBoundingClientRect().top));
      setHeight(prev => (prev === h ? prev : h));
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = new ResizeObserver(fit); ro.observe(document.body);
    return () => { window.removeEventListener('resize', fit); ro.disconnect(); };
  }, []);

  useEffect(() => {
    if (cmdRef) cmdRef.current = cmd => frame.current?.contentWindow?.postMessage({ type: 'dsc-cmd', cmd }, '*');
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.data?.jobId !== job.id) return;
      if (e.data.type === 'dsc-save') cb.current.onSave(e.data.payload as DscSave);
      if (e.data.type === 'dsc-ui') cb.current.onUi?.({ canUndo: !!e.data.canUndo, canRedo: !!e.data.canRedo });
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [job.id, cmdRef]);

  return <iframe ref={frame} title="Countertop drawing" srcDoc={doc} onLoad={showView} style={{ height }} className="bleed block bg-canvas" />;
}
