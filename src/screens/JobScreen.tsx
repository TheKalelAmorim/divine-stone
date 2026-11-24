import { useState } from 'react';
import { Job, JobStatus } from '../types';
import { useStore } from '../store';
import { quoteFor } from '../pricing';
import { DscQuoting } from './DscQuoting';
import { PricingPanel } from './PricingPanel';
import { Card, Label, Segmented, StatusPill, Btn, money } from '../ui';

type Tab = 'layout' | 'pricing' | 'details';
const STATUSES: JobStatus[] = ['Draft', 'Sent', 'Approved', 'Deposit Paid', 'Paid in Full', 'Overdue'];

export function JobScreen({ jobId, back }: { jobId: string; back: () => void }) {
  const { jobs, clients, settings, saveJob, saveClient, deleteJob } = useStore();
  const [tab, setTab] = useState<Tab>('layout');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const job = jobs.find(j => j.id === jobId);
  if (!job) return <p className="p-6">This job no longer exists. <button className="text-mint-700" onClick={back}>Back to jobs</button></p>;
  const client = clients.find(c => c.id === job.clientId);
  const q = quoteFor(job, settings);
  const save = (patch: Partial<Job>) => saveJob({ ...job, ...patch });

  return (
    <div className="space-y-3 sm:space-y-4">
      {tab === 'layout' && (
        <div className="flex items-center gap-3 sm:hidden">
          <button onClick={back} className="text-sm font-medium text-mint-700">←</button>
          <h1 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{job.title}</h1>
          <span className="font-display font-semibold tabular-nums">{money(q.totalPrice)}</span>
        </div>
      )}
      <div className={`flex-wrap items-start justify-between gap-3 ${tab === 'layout' ? 'hidden sm:flex' : 'flex'}`}>
        <div className="min-w-0">
          <button onClick={back} className="mb-1 text-sm font-medium text-mint-700">← Jobs</button>
          <h1 className="font-display text-2xl font-semibold text-balance">{job.title}</h1>
          <p className="text-sm text-slate-500">{client?.name} · {client?.address}</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusPill s={job.status} />
          <div className="text-right">
            <div className="font-display text-xl font-semibold tabular-nums">{money(q.totalPrice)}</div>
            <div className="text-xs text-slate-500 tabular-nums">Vendor engine · {q.marginPct.toFixed(0)}% margin · {money(q.profit)} profit</div>
          </div>
        </div>
      </div>
      <div className="sticky top-[env(safe-area-inset-top,0px)] z-10 -mx-1 bg-canvas/95 px-1 py-1 backdrop-blur">
        <Segmented value={tab} onChange={setTab} options={[{ v: 'layout', label: 'Layout' }, { v: 'pricing', label: 'Cost & margin' }, { v: 'details', label: 'Details' }]} />
      </div>

      {tab === 'layout' && <DscQuoting job={job} onSave={dsc => save({ dsc })} />}
      {tab === 'pricing' && <PricingPanel job={job} settings={settings} onChange={pricing => save({ pricing })} />}
      {tab === 'details' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <Label>Job</Label>
            <input id="job-title" value={job.title} onChange={e => save({ title: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5 font-semibold" />
            <div>
              <Label>Status</Label>
              <div className="flex flex-wrap gap-2">
                {STATUSES.map(s => (
                  <button key={s} onClick={() => save({ status: s })} className={`rounded-full px-3 py-1.5 text-sm ${job.status === s ? 'bg-mint-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{s}</button>
                ))}
              </div>
            </div>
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
              {(['name', 'address', 'phone', 'email', 'referral'] as const).map(k => (
                <div key={k}>
                  <div className="mb-1 text-xs capitalize text-slate-500">{k === 'referral' ? 'Referral source' : k}</div>
                  <input id={`client-${k}`} value={client[k]} onChange={e => saveClient({ ...client, [k]: e.target.value })} className="w-full rounded-xl border border-line px-3 py-2.5" />
                </div>
              ))}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
