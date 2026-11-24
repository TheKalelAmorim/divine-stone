import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Job } from '../types';
import { dscDocument, DscSave } from '../dsc/bridge';

/** Your DSC Quoting tool, running as this job's layout + client quote. */
export function DscQuoting({ job, onSave }: { job: Job; onSave: (d: DscSave) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const save = useRef(onSave);
  save.current = onSave;
  // Built once per job: rebuilding would reload the tool and drop undo history.
  const doc = useMemo(() => dscDocument(job.id, job.dsc?.state ?? null), [job.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fill exactly the screen space below the app's header, so the tool's own
  // scrolling is the only scrolling needed (a finger on the tool can't scroll the page).
  const [height, setHeight] = useState(600);
  useLayoutEffect(() => {
    const fit = () => {
      const el = frame.current; if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(340, window.innerHeight - top - 72)); // leaves room for the price bar
    };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'dsc-save' && e.data.jobId === job.id) save.current(e.data.payload as DscSave);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [job.id]);

  return (
    <iframe ref={frame} title="DSC Quoting" srcDoc={doc} style={{ height }}
      className="block w-full rounded-2xl border border-line bg-white" />
  );
}
