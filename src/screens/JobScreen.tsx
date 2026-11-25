import { useEffect, useRef, useState } from 'react';
import { Job, JobStatus, REFERRALS, Referral } from '../types';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { DscQuoting, DscCmd, DscUi } from './DscQuoting';
import { PricingPanel } from './PricingPanel';
import { Card, Label, Segmented, StatusPill, Btn, money, ToolButton, IconUndo, IconRedo } from '../ui';

type Tab = 'draw' | 'slabs' | 'pricing' | 'send' | 'details';
// Draw and Layout share one drawing tool (the iframe), so switching keeps its state and undo history.
const onCanvas = (t: Tab) => t === 'draw' || t === 'slabs';
const STEPS: { v: Tab; label: string; short: string }[] = [
  { v: 'draw', label: '1 Draw', short: 'Draw' }, { v: 'slabs', label: '2 Layout', short: 'Layout' },
  { v: 'pricing', label: '3 Price', short: 'Price' }, { v: 'send', label: '4 Send', short: 'Send' },
];
const NEXT: Partial<Record<Tab, [Tab, string]>> = { draw: ['slabs', 'Layout →'], slabs: ['pricing', 'Price →'], pricing: ['send', 'Send →'] };
const STATUSES: JobStatus[] = ['Draft', 'Sent', 'Approved', 'Deposit Paid', 'Paid in Full', 'Overdue'];

export function JobScreen({ jobId, back }: { jobId: string; back: () => void }) {
  const { jobs, clients, settings, saveJob, saveClient, deleteJob } = useStore();
  const [tab, setTab] = useState<Tab>('draw');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ui, setUi] = useState<DscUi>({ canUndo: false, canRedo: false });
  const cmd = useRef<(c: DscCmd) => void>(() => {});
  // While drawing, the iPhone layout goes full-screen (see .app-header in index.css).
  useEffect(() => {
    if (onCanvas(tab)) document.body.dataset.immersive = '1'; else delete document.body.dataset.immersive;
    return () => { delete document.body.dataset.immersive; };
  }, [tab]);
  const job = jobs.find(j => j.id === jobId);
  if (!job) return <p className="p-6">This job no longer exists. <button className="text-mint-700" onClick={back}>Back to jobs</button></p>;
  const client = clients.find(c => c.id === job.clientId);
  const q = quoteFor(job, settings);
  const save = (patch: Partial<Job>) => saveJob({ ...job, ...patch });
  const undoRedo = (
    <div className="flex overflow-hidden rounded-xl border border-line bg-white shadow-sm" role="group" aria-label="History">
      <ToolButton label="Undo" disabled={!ui.canUndo} onClick={() => cmd.current('undo')} icon={<IconUndo />} />
      <ToolButton label="Redo" disabled={!ui.canRedo} onClick={() => cmd.current('redo')} icon={<IconRedo />} divider />
    </div>
  );

  return (
    <div className={`space-y-3 sm:space-y-4 ${onCanvas(tab) ? '' : 'pb-20'}`}>
      {onCanvas(tab) && (
        // iPhone, full-screen: back · steps · undo/redo in one row
        <div className="compact-only items-center gap-1 pt-1">
          <button onClick={back} aria-label="Back to jobs" className="grid shrink-0 place-items-center rounded-xl text-xl text-mint-700">←</button>
          <div className="min-w-0 flex-1"><Segmented compact value={tab} onChange={setTab} options={STEPS.map(s => ({ v: s.v, label: s.short }))} /></div>
          {undoRedo}
        </div>
      )}
      <div className={`flex-wrap items-start justify-between gap-3 flex ${onCanvas(tab) ? 'wide-only' : ''}`}>
        <div className="min-w-0">
          <button onClick={back} className="mb-1 text-sm font-medium text-mint-700">← Jobs</button>
          <h1 className="font-display text-2xl font-semibold text-balance">{job.title}</h1>
          <p className="text-sm text-slate-500">{client?.name} · {client?.address}</p>
        </div>
        <div className="flex items-center gap-2">
          {onCanvas(tab) && undoRedo}
          <StatusPill s={job.status} />
        </div>
      </div>
      <div className={`sticky top-[env(safe-area-inset-top,0px)] z-10 -mx-1 bg-canvas/95 px-1 py-1 backdrop-blur ${onCanvas(tab) ? 'wide-only' : ''}`}>
        <Segmented value={tab} onChange={setTab} options={[...STEPS.map(s => ({ v: s.v, label: s.label })), { v: 'details' as Tab, label: 'Details' }]} />
      </div>

      {onCanvas(tab) && <DscQuoting job={job} view={tab === 'slabs' ? 'layout' : 'draw'} onSave={dsc => save({ dsc })} onUi={setUi} cmdRef={cmd} />}
      {tab === 'send' && (
        <div className="mx-auto max-w-2xl space-y-4">
          <Card className="space-y-3">
            <Label>What the client sees</Label>
            <div>
              <div className="font-semibold">{client?.name}</div>
              <div className="text-sm text-slate-500">{client?.address}</div>
            </div>
            <div className="divide-y divide-line text-sm">
              {q.lines.filter(l => l.clientVisible).map(l => (
                <div key={l.key} className="flex justify-between gap-2 py-2"><span>{l.label}</span><span className="tabular-nums">{money(l.price)}</span></div>
              ))}
              <div className="flex justify-between py-2 font-display text-lg font-semibold"><span>Total</span><span className="tabular-nums">{money(q.totalPrice)}</span></div>
            </div>
            <p className="text-xs text-slate-500">Your costs, markup and vendor names never appear on the client's copy.</p>
          </Card>
          <Card className="space-y-3">
            <Label>Status</Label>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map(s => (
                <button key={s} onClick={() => save({ status: s })} className={`rounded-full px-3 py-1.5 text-sm ${job.status === s ? 'bg-mint-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{s}</button>
              ))}
            </div>
          </Card>
          <Card className="space-y-2 bg-slate-50">
            <Label>Coming in Phase 2</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {['Client quote PDF', 'Email to client', 'Convert to invoice'].map(t => (
                <button key={t} disabled className="rounded-xl border border-dashed border-slate-300 py-2.5 text-sm text-slate-400">{t}</button>
              ))}
            </div>
          </Card>
        </div>
      )}
      {tab === 'pricing' && <PricingPanel job={job} settings={settings} onChange={pricing => save({ pricing })} />}
      {tab === 'details' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <Label>Job</Label>
            <input id="job-title" value={job.title} onChange={e => save({ title: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5 font-semibold" />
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
            <Card className="space-y-3">
              <Label>Client</Label>
              {(['name', 'address', 'phone', 'email'] as const).map(k => (
                <div key={k}>
                  <div className="mb-1 text-xs capitalize text-slate-500">{k}</div>
                  <input id={`client-${k}`} value={client[k]} onChange={e => saveClient({ ...client, [k]: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5" />
                </div>
              ))}
              <div>
                <div className="mb-1 text-xs text-slate-500">Referral source</div>
                <div className="flex flex-wrap gap-2">
                  {REFERRALS.map(r => (
                    <button key={r} onClick={() => saveClient({ ...client, referral: (client.referral === r ? '' : r) as Referral })}
                      className={`min-h-11 rounded-full px-4 text-sm ${client.referral === r ? 'bg-mint-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{r}</button>
                  ))}
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
      <div id="price-bar" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="gutter mx-auto flex max-w-7xl items-center gap-2 whitespace-nowrap py-2.5 sm:gap-3">
          <div className="font-display text-xl font-semibold tabular-nums">{money(q.totalPrice)}</div>
          <div className={`rounded-full px-2 py-0.5 text-xs font-semibold sm:text-sm tabular-nums ${q.marginPct < 20 ? 'bg-amber-100 text-amber-800' : 'bg-mint-50 text-mint-700'}`}>{q.marginPct.toFixed(0)}% margin</div>
          <div className="text-xs text-slate-500 tabular-nums sm:text-sm">{money(q.profit)} profit</div>
          <div className="flex-1" />
          {NEXT[tab] && <Btn kind="primary" className="px-3" onClick={() => setTab(NEXT[tab]![0])}>{NEXT[tab]![1]}</Btn>}
        </div>
      </div>
    </div>
  );
}
