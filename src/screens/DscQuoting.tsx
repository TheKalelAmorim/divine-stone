import { useEffect, useMemo, useRef } from 'react';
import { Job } from '../types';
import { dscDocument, DscSave } from '../dsc/bridge';

/** Your DSC Quoting tool, running as this job's layout + client quote. */
export function DscQuoting({ job, onSave }: { job: Job; onSave: (d: DscSave) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const save = useRef(onSave);
  save.current = onSave;
  // Built once per job: rebuilding would reload the tool and drop undo history.
  const doc = useMemo(() => dscDocument(job.id, job.dsc?.state ?? null), [job.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'dsc-save' && e.data.jobId === job.id) save.current(e.data.payload as DscSave);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [job.id]);

  return (
    <iframe ref={frame} title="DSC Quoting" srcDoc={doc}
      className="block h-[calc(100dvh-210px)] min-h-[560px] w-full rounded-2xl border border-line bg-white" />
  );
}
