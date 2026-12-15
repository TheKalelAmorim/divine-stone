import { useState } from 'react';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { uid, blankJob } from '../seed';
import { Btn, PageHead, List, Row, Field, money } from '../ui';

export function JobsList({ open, startAdding = false }: { open: (id: string) => void; startAdding?: boolean }) {
  const { jobs, clients, settings, saveJob, saveClient } = useStore();
  const [adding, setAdding] = useState(startAdding);
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('new');
  const [clientName, setClientName] = useState('');

  const create = () => {
    let cid = clientId;
    if (cid === 'new') {
      cid = uid();
      saveClient({ id: cid, name: clientName.trim() || 'New client', address: '', phone: '', email: '', referral: '', notes: '' });
    }
    const job = blankJob(settings, cid, title);
    saveJob(job); setAdding(false); setTitle(''); setClientName(''); open(job.id);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-8">
      <PageHead title="Jobs" action={<Btn kind="primary" className="shrink-0" onClick={() => setAdding(a => !a)}>New</Btn>} />

      {adding && (
        <div className="space-y-3 rounded-xl border border-line bg-white p-4">
          <Field id="new-title" label="Job name" placeholder="Smith kitchen" value={title} onChange={setTitle} />
          <label className="block">
            <span className="mb-1 block text-sm text-slate-500">Client</span>
            <select id="new-client" value={clientId} onChange={e => setClientId(e.target.value)} className="block w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base">
              <option value="new">New client</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {clientId === 'new' && <Field id="new-client-name" label="Client name" value={clientName} onChange={setClientName} autoComplete="name" />}
          <div className="flex gap-2">
            <Btn kind="primary" onClick={create}>Create</Btn>
            <Btn onClick={() => setAdding(false)}>Cancel</Btn>
          </div>
        </div>
      )}

      <List empty="No jobs yet.">
        {jobs.map(j => (
          <Row key={j.id} onClick={() => open(j.id)} title={j.title}
            sub={[clients.find(c => c.id === j.clientId)?.name, j.status].filter(Boolean).join(' · ')}
            right={money(quoteFor(j, settings).totalPrice)} />
        ))}
      </List>
    </div>
  );
}
