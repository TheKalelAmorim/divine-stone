import { useEffect, useMemo, useRef } from 'react';
import { dscDocument, DscSave } from './dsc/bridge';
import { THICKNESSES, type Stone } from './types';

/** The drawing tool (Draw + Layout), in its own frame. Built once per drawing id, so switching
 *  between Draw and Layout keeps undo history. */
export function Frame({ id, state, view, stone, onSave }: {
  id: string; state: unknown; view: 'draw' | 'layout'; stone: Stone; onSave: (d: DscSave) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef({ view, stone, onSave });
  live.current = { view, stone, onSave };
  const send = () => {
    const w = frame.current?.contentWindow; if (!w) return;
    const { stone: s, view: v } = live.current;
    const label = `${s.type} · ${THICKNESSES.find(t => t.mm === s.mm)?.label ?? s.mm + ' mm'}`;
    w.postMessage({ type: 'dsc-cmd', cmd: 'material', label, stoneType: s.type, mm: s.mm }, '*');
    w.postMessage({ type: 'dsc-cmd', cmd: 'view', view: v }, '*');
  };
  useEffect(send, [view, stone.type, stone.mm]);
  const doc = useMemo(() => dscDocument(id, state), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.data?.jobId !== id) return;
      if (e.data.type === 'dsc-save') live.current.onSave(e.data.payload as DscSave);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [id]);
  return <iframe ref={frame} title="Countertop drawing" srcDoc={doc} onLoad={send} className="absolute inset-0 block h-full w-full border-0 bg-canvas" />;
}
