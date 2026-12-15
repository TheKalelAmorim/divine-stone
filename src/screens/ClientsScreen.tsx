import { useState } from 'react';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { uid, blankJob } from '../seed';
import { Client, Job, Settings, REFERRALS, Referral } from '../types';
import { Card, Btn, Label, StatusPill, money } from '../ui';
import { LayoutThumb } from './LayoutThumb';

const field = 'block w-full min-w-0 rounded-xl border border-line px-3 py-2.5 text-base';

/** What a job is worth and what has come in, from its status (50% deposit, 50% at installation). */
function jobMoney(j: Job, s: Settings) {
  const total = quoteFor(j, s).totalPrice;
  const paid = j.status === 'Paid in Full' ? total : j.status === 'Deposit Paid' ? Math.round(total / 2 * 100) / 100 : 0;
  const owed = j.status === 'Approved' || j.status === 'Deposit Paid' || j.status === 'Overdue' ? total - paid : 0;
  return { total, paid, owed };
}
function totals(jobs: Job[], s: Settings) {
  return jobs.reduce((a, j) => { const m = jobMoney(j, s); return { total: a.total + m.total, paid: a.paid + m.paid, owed: a.owed + m.owed }; }, { total: 0, paid: 0, owed: 0 });
}

/** A client's contact details, referral source and notes (used here and on a job's Details step). */
export function ClientFields({ client, save, withNotes = true }: { client: Client; save: (c: Client) => void; withNotes?: boolean }) {
  const rows: [keyof Client, string, string, string][] = [
    ['name', 'Name', 'text', 'name'], ['phone', 'Phone', 'tel', 'tel'], ['email', 'Email', 'email', 'email'], ['address', 'Address', 'text', 'street-address'],
  ];
  return (
    <div className="space-y-3">
      {rows.map(([k, l, type, ac]) => (
        <label key={k} className="block">
          <span className="mb-1 block text-xs text-slate-500">{l}</span>
          <input id={`client-${k}`} type={type} autoComplete={ac} value={client[k]} onChange={e => save({ ...client, [k]: e.target.value })} className={field} />
        </label>
      ))}
      <div>
        <div className="mb-1 text-xs text-slate-500">Referral source</div>
        <div className="flex flex-wrap gap-2">
          {REFERRALS.map(r => (
            <button key={r} onClick={() => save({ ...client, referral: (client.referral === r ? '' : r) as Referral })}
              className={`min-h-11 rounded-full px-4 text-sm ${client.referral === r ? 'bg-mint-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{r}</button>
          ))}
        </div>
      </div>
      {withNotes && (
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Notes</span>
          <textarea id="client-notes" rows={3} value={client.notes} onChange={e => save({ ...client, notes: e.target.value })} className={field}
            placeholder="Gate code, best time to call, preferences…" />
        </label>
      )}
    </div>
  );
}

/** Call / Text / Email / Map: one tap from the client's page. Missing details show disabled. */
function Contact({ c }: { c: Client }) {
  const digits = c.phone.replace(/[^\d+]/g, '');
  const links: [string, string | null][] = [
    ['Call', digits ? `tel:${digits}` : null], ['Text', digits ? `sms:${digits}` : null],
    ['Email', c.email.trim() ? `mailto:${c.email.trim()}` : null], ['Map', c.address.trim() ? `https://maps.apple.com/?q=${encodeURIComponent(c.address.trim())}` : null],
  ];
  return (
    <div className="grid grid-cols-4 gap-2">
      {links.map(([l, href]) => href
        ? <a key={l} href={href} target={l === 'Map' ? '_blank' : undefined} rel="noreferrer" className="grid min-h-11 place-items-center rounded-xl bg-mint-50 text-sm font-semibold text-mint-700">{l}</a>
        : <span key={l} className="grid min-h-11 place-items-center rounded-xl bg-slate-50 text-sm text-slate-300">{l}</span>)}
    </div>
  );
}

export function ClientsScreen({ openJob, clientId, setClientId }: { openJob: (id: string) => void; clientId: string | null; setClientId: (id: string | null) => void }) {
  const { clients, jobs, settings, saveClient, deleteClient, saveJob } = useStore();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', phone: '', email: '', address: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const client = clientId ? clients.find(c => c.id === clientId) : undefined;
  if (client) {
    const theirs = jobs.filter(j => j.clientId === client.id);
    const t = totals(theirs, settings);
    const newQuote = () => { const j = blankJob(settings, client.id, `${client.name.split(' ').slice(-1)[0] || 'New'} quote`); saveJob(j); openJob(j.id); };
    return (
      <div className="mx-auto max-w-3xl space-y-3 pb-8">
        <button onClick={() => { setClientId(null); setConfirmDelete(false); }} className="min-h-11 text-sm font-medium text-mint-700">← Clients</button>
        <div>
          <h1 className="font-display text-2xl font-semibold">{client.name || 'Unnamed client'}</h1>
          <p className="text-sm text-slate-500">{theirs.length} job{theirs.length === 1 ? '' : 's'}{client.referral ? ` · ${client.referral}` : ''}</p>
        </div>
        <Contact c={client} />
        <div className="grid grid-cols-3 gap-2">
          {([['Quoted', t.total], ['Paid', t.paid], ['Owed', t.owed]] as const).map(([l, v]) => (
            <Card key={l} className="p-3">
              <div className="text-xs text-slate-500">{l}</div>
              <div id={`client-${l.toLowerCase()}`} className={`font-display text-lg font-semibold tabular-nums ${l === 'Owed' && v > 0 ? 'text-amber-700' : ''}`}>{money(v)}</div>
            </Card>
          ))}
        </div>
        <Card className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label>Jobs</Label>
            <Btn kind="primary" onClick={newQuote}>+ New quote</Btn>
          </div>
          {theirs.length === 0 && <p className="text-sm text-slate-500">No jobs yet.</p>}
          {theirs.map(j => (
            <button key={j.id} onClick={() => openJob(j.id)} className="flex w-full items-center gap-3 rounded-xl border border-line p-2 text-left active:scale-[.99]">
              <LayoutThumb state={j.dsc?.state} className="h-12 w-16 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{j.title}</div>
                <div className="text-xs text-slate-500">{j.createdAt}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold tabular-nums">{money(jobMoney(j, settings).total)}</div>
                <StatusPill s={j.status} />
              </div>
            </button>
          ))}
        </Card>
        <Card><Label>Details</Label><ClientFields client={client} save={saveClient} /></Card>
        <Card>
          {theirs.length > 0
            ? <p className="text-sm text-slate-500">To delete this client, delete their jobs first.</p>
            : confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">Delete {client.name || 'this client'}?</span>
                <Btn kind="danger" onClick={() => { deleteClient(client.id); setClientId(null); setConfirmDelete(false); }}>Delete</Btn>
                <Btn onClick={() => setConfirmDelete(false)}>Keep</Btn>
              </div>
            ) : <Btn kind="danger" onClick={() => setConfirmDelete(true)}>Delete client</Btn>}
        </Card>
      </div>
    );
  }

  const q = search.trim().toLowerCase(), qDigits = q.replace(/\D/g, '');
  const list = clients
    .filter(c => !q || [c.name, c.phone, c.email, c.address].some(v => v.toLowerCase().includes(q)) || (qDigits.length >= 3 && c.phone.replace(/\D/g, '').includes(qDigits)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const create = () => {
    const c: Client = { id: uid(), name: draft.name.trim() || 'New client', phone: draft.phone.trim(), email: draft.email.trim(), address: draft.address.trim(), referral: '', notes: '' };
    saveClient(c); setAdding(false); setDraft({ name: '', phone: '', email: '', address: '' }); setClientId(c.id);
  };
  const all = totals(jobs, settings);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold">Clients</h1>
          <p className="text-sm text-slate-500">{clients.length} clients{all.owed > 0 ? ` · ${money(all.owed)} owed` : ''}</p>
        </div>
        <Btn kind="primary" className="shrink-0 whitespace-nowrap" onClick={() => setAdding(a => !a)}>+ New client</Btn>
      </div>

      {adding && (
        <Card className="mx-auto w-full max-w-xl space-y-3">
          <Label>New client</Label>
          <input id="nc-name" placeholder="Name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} className={field} autoComplete="name" />
          <div className="grid gap-3 sm:grid-cols-2">
            <input id="nc-phone" type="tel" placeholder="Phone" value={draft.phone} onChange={e => setDraft({ ...draft, phone: e.target.value })} className={field} autoComplete="tel" />
            <input id="nc-email" type="email" placeholder="Email" value={draft.email} onChange={e => setDraft({ ...draft, email: e.target.value })} className={field} autoComplete="email" />
          </div>
          <input id="nc-address" placeholder="Address" value={draft.address} onChange={e => setDraft({ ...draft, address: e.target.value })} className={field} autoComplete="street-address" />
          <div className="flex gap-2">
            <Btn kind="primary" className="flex-1 sm:flex-none" onClick={create}>Add client</Btn>
            <Btn onClick={() => setAdding(false)}>Cancel</Btn>
          </div>
        </Card>
      )}

      <input id="client-search" type="search" placeholder="Search name, phone, email or address" value={search} onChange={e => setSearch(e.target.value)} className={`${field} bg-white`} />

      {list.length === 0 && <p className="text-sm text-slate-500">{clients.length ? 'No client matches that search.' : 'No clients yet. Tap + New client to add one.'}</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map(c => {
          const theirs = jobs.filter(j => j.clientId === c.id);
          const t = totals(theirs, settings);
          return (
            <button key={c.id} onClick={() => setClientId(c.id)} className="rounded-2xl border border-line bg-white p-4 text-left transition hover:border-mint-500 active:scale-[.99]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{c.name || 'Unnamed client'}</div>
                  <div className="truncate text-sm text-slate-500">{c.phone || c.email || c.address || 'No contact details'}</div>
                </div>
                {c.referral && <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">{c.referral}</span>}
              </div>
              <div className="mt-3 flex items-end justify-between text-sm">
                <span className="text-slate-500">{theirs.length} job{theirs.length === 1 ? '' : 's'}</span>
                <span className="text-right tabular-nums">
                  <span className="font-semibold">{money(t.total)}</span>
                  {t.owed > 0 && <span className="block text-xs font-semibold text-amber-700">{money(t.owed)} owed</span>}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
