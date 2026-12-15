import { useState } from 'react';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { uid, blankJob } from '../seed';
import { Client, REFERRALS, Referral } from '../types';
import { Btn, PageHead, Section, List, Row, Field, money } from '../ui';

/** A client's contact details, referral source and notes (used here and on a job's Details step). */
export function ClientFields({ client, save, withNotes = true }: { client: Client; save: (c: Client) => void; withNotes?: boolean }) {
  const put = (k: keyof Client) => (v: string) => save({ ...client, [k]: v });
  return (
    <div className="space-y-3">
      <Field id="client-name" label="Name" value={client.name} onChange={put('name')} autoComplete="name" />
      <Field id="client-phone" label="Phone" type="tel" value={client.phone} onChange={put('phone')} autoComplete="tel" />
      <Field id="client-email" label="Email" type="email" value={client.email} onChange={put('email')} autoComplete="email" />
      <Field id="client-address" label="Address" value={client.address} onChange={put('address')} autoComplete="street-address" />
      <label className="block">
        <span className="mb-1 block text-sm text-slate-500">Referral</span>
        <select id="client-referral" value={client.referral} onChange={e => save({ ...client, referral: e.target.value as Referral })}
          className="block w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base">
          <option value="">None</option>
          {REFERRALS.map(r => <option key={r}>{r}</option>)}
        </select>
      </label>
      {withNotes && (
        <label className="block">
          <span className="mb-1 block text-sm text-slate-500">Notes</span>
          <textarea id="client-notes" rows={3} value={client.notes} onChange={e => save({ ...client, notes: e.target.value })}
            className="block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-base" />
        </label>
      )}
    </div>
  );
}

export function ClientsScreen({ openJob, clientId, setClientId }: { openJob: (id: string) => void; clientId: string | null; setClientId: (id: string | null) => void }) {
  const { clients, jobs, settings, saveClient, deleteClient, saveJob } = useStore();
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const client = clientId ? clients.find(c => c.id === clientId) : undefined;
  if (client) {
    const theirs = jobs.filter(j => j.clientId === client.id);
    const newQuote = () => { const j = blankJob(settings, client.id, `${client.name.split(' ').slice(-1)[0] || 'New'} quote`); saveJob(j); openJob(j.id); };
    return (
      <div className="mx-auto max-w-2xl space-y-5 pb-8">
        <button onClick={() => { setClientId(null); setConfirmDelete(false); }} className="min-h-11 text-sm font-medium text-mint-700">← Clients</button>
        <PageHead title={client.name || 'Unnamed client'} />
        <ClientFields client={client} save={saveClient} />

        <Section title="Jobs" action={<Btn onClick={newQuote}>New quote</Btn>}>
          <List empty="No jobs yet.">
            {theirs.map(j => <Row key={j.id} onClick={() => openJob(j.id)} title={j.title} sub={j.status} right={money(quoteFor(j, settings).totalPrice)} />)}
          </List>
        </Section>

        {theirs.length === 0 && (confirmDelete
          ? <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Delete {client.name || 'this client'}?</span>
              <Btn kind="danger" onClick={() => { deleteClient(client.id); setClientId(null); setConfirmDelete(false); }}>Delete</Btn>
              <Btn onClick={() => setConfirmDelete(false)}>Keep</Btn>
            </div>
          : <Btn kind="danger" onClick={() => setConfirmDelete(true)}>Delete client</Btn>)}
      </div>
    );
  }

  const q = search.trim().toLowerCase(), qDigits = q.replace(/\D/g, '');
  const list = clients
    .filter(c => !q || [c.name, c.phone, c.email, c.address].some(v => v.toLowerCase().includes(q)) || (qDigits.length >= 3 && c.phone.replace(/\D/g, '').includes(qDigits)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const create = () => {
    const c: Client = { id: uid(), name: 'New client', phone: '', email: '', address: '', referral: '', notes: '' };
    saveClient(c); setClientId(c.id);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-8">
      <PageHead title="Clients" action={<Btn kind="primary" className="shrink-0" onClick={create}>New</Btn>} />
      <input id="client-search" type="search" placeholder="Search" value={search} onChange={e => setSearch(e.target.value)}
        className="block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-base" />
      <List empty={clients.length ? 'No matches.' : 'No clients yet.'}>
        {list.map(c => <Row key={c.id} onClick={() => setClientId(c.id)} title={c.name || 'Unnamed client'} sub={c.phone || c.email || c.address || undefined} />)}
      </List>
    </div>
  );
}
