import { useEffect, useState } from 'react';
import { Job, JobStatus, THICKNESS_LABEL, jobThickness } from '../types';
import { ClientFields } from './ClientsScreen';
import { installDate, withInstallDate } from '../lib/quotes';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { DscQuoting } from './DscQuoting';
import { PricingPanel } from './PricingPanel';
import { Render3D } from '../render3d/Render3D';
import { SendTab } from '../send/SendTab';
import { Card, Label, Segmented, Btn, money } from '../ui';

export type Tab = 'draw' | 'slabs' | 'render' | 'pricing' | 'send' | 'details';
// Draw and Layout share one drawing tool (the iframe), so switching keeps its state and undo history.
const onCanvas = (t: Tab) => t === 'draw' || t === 'slabs';
// Draw, Layout and 3D fill the screen below the step bar; the page itself never scrolls there.
const fullScreen = (t: Tab) => onCanvas(t) || t === 'render';
const STEPS: { v: Tab; short: string }[] = [
  { v: 'draw', short: 'Draw' }, { v: 'slabs', short: 'Layout' }, { v: 'render', short: '3D' }, { v: 'pricing', short: 'Price' }, { v: 'send', short: 'Send' }, { v: 'details', short: 'Details' },
];
const STATUSES: JobStatus[] = ['Draft', 'Sent', 'Approved', 'Deposit Paid', 'Paid in Full', 'Overdue'];

export function JobScreen({ jobId, back, startTab = 'draw', backLabel = 'Jobs' }: { jobId: string; back: () => void; startTab?: Tab; backLabel?: string }) {
  const { jobs, clients, settings, saveJob, saveClient, deleteJob, setSettings } = useStore();
  const [tab, setTab] = useState<Tab>(startTab);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Inside a job the iPhone layout goes full-screen on every step (see .app-header in index.css),
  // so the step bar sits in the same place throughout.
  useEffect(() => {
    document.body.dataset.immersive = '1';
    return () => { delete document.body.dataset.immersive; };
  }, []);
  // Draw / Layout: lock the page so only the canvas moves (no rubber-band bounce or scroll
  // that would slide the canvas under the step bar and show a gray gap).
  useEffect(() => {
    if (!fullScreen(tab)) return;
    const html = document.documentElement;
    html.classList.add('canvas-lock'); window.scrollTo(0, 0);
    const stop = (e: TouchEvent) => { if (e.cancelable && !(e.target as Element).closest?.('.overflow-x-auto')) e.preventDefault(); };
    document.addEventListener('touchmove', stop, { passive: false });
    return () => { html.classList.remove('canvas-lock'); document.removeEventListener('touchmove', stop); };
  }, [tab]);
  const job = jobs.find(j => j.id === jobId);
  if (!job) return <p className="p-6">This job no longer exists. <button className="text-mint-700" onClick={back}>Back to jobs</button></p>;
  const client = clients.find(c => c.id === job.clientId);
  const q = quoteFor(job, settings);
  const mat = settings.materials.find(m => m.id === job.pricing.materialId) ?? settings.materials[0];
  const materialLabel = mat ? `${mat.name} · ${THICKNESS_LABEL[jobThickness(mat, job.pricing.thicknessMm)]}` : '';
  const save = (patch: Partial<Job>) => saveJob({ ...job, ...patch });

  return (
    <div className={fullScreen(tab) ? '' : 'space-y-3 pb-[calc(2rem+env(safe-area-inset-bottom))]'}>
      {/* One compact bar on every step, at the very top of the screen (status-bar room only when
          opened from the home screen, see .safe-top): back · steps (job title alongside on iPad).
          Undo / Redo float on the canvas itself, on Draw and Layout. */}
      <div className="bleed safe-top sticky top-0 z-10 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-[52px] max-w-7xl items-center gap-0.5 px-1 py-1 sm:gap-3 sm:px-4">
        <button onClick={back} aria-label={`Back to ${backLabel.toLowerCase()}`} className="grid shrink-0 place-items-center rounded-xl text-xl text-mint-700 sm:hidden">←</button>
        <div className="hidden min-w-0 shrink sm:block">
          <button onClick={back} className="text-sm font-medium text-mint-700" style={{ minHeight: 0 }}>← {backLabel}</button>
          <div className="truncate font-display text-lg font-semibold leading-tight">{job.title}</div>
          <div className="truncate text-xs text-slate-500">{client?.name}</div>
        </div>
        <div className="no-scrollbar min-w-0 flex-1 overflow-x-auto sm:ml-auto sm:max-w-xl"><Segmented compact value={tab} onChange={setTab} options={STEPS.map(s => ({ v: s.v, label: s.short }))} /></div>
      </div>
      </div>

      {/* straight under the step bar: no gap, so the canvas gets the full height */}
      {/* client-facing 3D: no prices; the drawing canvas is closed while it shows (battery) */}
      {tab === 'render' && <Render3D job={job} settings={settings} />}
      {onCanvas(tab) && <DscQuoting job={job} view={tab === 'slabs' ? 'layout' : 'draw'} material={materialLabel} stoneType={mat?.type} thicknessMm={mat ? jobThickness(mat, job.pricing.thicknessMm) : undefined} onSave={dsc => save({ dsc })} />}
      {tab === 'send' && <SendTab job={job} client={client} settings={settings} save={save} setSettings={setSettings} />}
      {tab === 'pricing' && <PricingPanel job={job} settings={settings} onChange={pricing => save({ pricing })} />}
      {tab === 'details' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <Label>Job</Label>
            <input id="job-title" value={job.title} onChange={e => save({ title: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5 font-semibold" />
            <label className="block">
              <Label>Installation date</Label>
              <input id="install-date" type="date" value={installDate(job) ?? ''} onChange={e => save(withInstallDate(job, e.target.value))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
            </label>
            <div>
              <Label>Notes</Label>
              <textarea id="job-notes" value={job.notes} rows={4} onChange={e => save({ notes: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5" placeholder="Site access, cabinet install date, client preferences…" />
            </div>
            {confirmDelete ? (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm">
                <span className="flex-1 text-red-800">Delete this job and its layout?</span>
                <Btn kind="danger" onClick={() => { deleteJob(job.id); back(); }}>Delete</Btn>
                <Btn onClick={() => setConfirmDelete(false)}>Keep</Btn>
              </div>
            ) : <Btn kind="danger" onClick={() => setConfirmDelete(true)}>Delete job</Btn>}
          </Card>
          {client && (
            <Card>
              <Label>Client</Label>
              <ClientFields client={client} save={saveClient} withNotes={false} />
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
