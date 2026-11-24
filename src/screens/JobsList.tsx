import { useState } from 'react';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { uid, newPricing } from '../seed';
import { Job } from '../types';
import { Card, Btn, Label, StatusPill, money } from '../ui';
import { LayoutThumb } from './LayoutThumb';

const PHASE_LABEL: Record<string, string> = { estimate: 'Estimate', waiting: 'Waiting', templating: 'Templating', fabrication: 'Fabrication', installation: 'Install' };

export function JobsList({ open }: { open: (id: string) => void }) {
  const { jobs, clients, settings, saveJob, saveClient } = useStore();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('new');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const today = new Date().toISOString().slice(0, 10);

  const create = () => {
    let cid = clientId;
    if (cid === 'new') {
      cid = uid();
      saveClient({ id: cid, name: clientName.trim() || 'New client', address: clientAddress.trim(), phone: clientPhone.trim(), email: '', referral: '', notes: '' });
    }
    const job: Job = { id: uid(), title: title.trim() || 'New quote', clientId: cid, createdAt: today, status: 'Draft', pieces: [],
      pricing: newPricing(settings), phases: [{ key: 'estimate', start: today, end: today }], notes: '' };
    saveJob(job); setAdding(false); setTitle(''); setClientName(''); setClientPhone(''); setClientAddress(''); open(job.id);
  };

  // w-full + min-w-0: text boxes have a built-in minimum width that otherwise pushes past a phone's edge
  const field = 'block w-full min-w-0 rounded-xl border border-line px-3 py-2.5 text-base';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold">Jobs</h1>
          <p className="text-sm text-slate-500">{jobs.length} jobs<span className="hidden sm:inline"> · tap one to open its layout and pricing</span></p>
        </div>
        <Btn kind="primary" className="shrink-0 whitespace-nowrap" onClick={() => setAdding(a => !a)}>+ New quote</Btn>
      </div>

      {adding && (
        <Card className="mx-auto w-full max-w-xl space-y-3">
          <Label>New quote</Label>
          <input id="new-title" placeholder="Job name, e.g. Smith kitchen" value={title} onChange={e => setTitle(e.target.value)} className={field} />
          <select id="new-client" value={clientId} onChange={e => setClientId(e.target.value)} className={`${field} bg-white`}>
            <option value="new">+ New client</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {clientId === 'new' && (
            <div className="space-y-3 rounded-xl bg-slate-50 p-3">
              <input id="new-client-name" placeholder="Client name" value={clientName} onChange={e => setClientName(e.target.value)} className={field} autoComplete="name" />
              <div className="grid gap-3 sm:grid-cols-2">
                <input id="new-client-phone" type="tel" placeholder="Phone (optional)" value={clientPhone} onChange={e => setClientPhone(e.target.value)} className={field} autoComplete="tel" />
                <input id="new-client-address" placeholder="Address (optional)" value={clientAddress} onChange={e => setClientAddress(e.target.value)} className={field} autoComplete="street-address" />
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <Btn kind="primary" className="flex-1 sm:flex-none" onClick={create}>Create quote</Btn>
            <Btn onClick={() => setAdding(false)}>Cancel</Btn>
          </div>
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {jobs.map(j => {
          const q = quoteFor(j, settings);
          const c = clients.find(x => x.id === j.clientId);
          const phase = [...j.phases].reverse().find(p => p.start <= today) ?? j.phases[0];
          return (
            <button key={j.id} onClick={() => open(j.id)} className="rounded-2xl border border-line bg-white p-4 text-left transition hover:border-mint-500 active:scale-[.99]">
              <div className="flex items-start gap-3">
                <LayoutThumb state={j.dsc?.state} className="h-16 w-24 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{j.title}</div>
                  <div className="truncate text-sm text-slate-500">{c?.name}</div>
                  <div className="mt-1"><StatusPill s={j.status} /></div>
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <div className="font-display text-xl font-semibold tabular-nums">{money(q.totalPrice)}</div>
                  <div className="text-xs text-slate-500 tabular-nums">{q.takeoff.totalSqFt.toFixed(1)} sq ft · {j.pricing.vendor === 'A' ? settings.vendorA.name : settings.vendorB.name}{q.fabOnly ? ' + installer' : ''}</div>
                </div>
                <div className="text-right text-xs">
                  <div className="whitespace-nowrap font-semibold text-mint-700 tabular-nums">{q.marginPct.toFixed(0)}% margin</div>
                  {phase && <div className="text-slate-500">{PHASE_LABEL[phase.key]}</div>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
