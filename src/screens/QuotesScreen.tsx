import { useState } from 'react';
import { useStore } from '../store';
import { quoteFor } from '../lib/pricingEngine';
import { statusPatch, stageOf, daysLeft, QuoteStage } from '../lib/quotes';
import { Job } from '../types';
import { VALID_DAYS } from '../send/doc';
import { Card, Btn, StatusPill, Segmented, money } from '../ui';

type Filter = 'open' | QuoteStage | 'all';
const FILTERS: { v: Filter; label: string }[] = [
  { v: 'open', label: 'Open' }, { v: 'sent', label: 'Sent' }, { v: 'draft', label: 'Drafts' }, { v: 'won', label: 'Won' }, { v: 'all', label: 'All' },
];
const short = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Where a quote stands, in a few words: "Expires in 12 days", "Expired 3 days ago", "Draft since Dec 2". */
function when(j: Job): { text: string; warn: boolean } {
  const st = stageOf(j.status);
  if (st === 'draft') return { text: `Draft since ${short(j.createdAt)}`, warn: false };
  if (st === 'won') return { text: j.status === 'Approved' ? 'Approved · not paid yet' : j.status, warn: j.status === 'Overdue' };
  const d = daysLeft(j);
  if (d === null) return { text: 'Sent', warn: false };
  if (d < 0) return { text: `Expired ${-d} day${d === -1 ? '' : 's'} ago`, warn: true };
  if (d === 0) return { text: 'Expires today', warn: true };
  return { text: `Expires in ${d} day${d === 1 ? '' : 's'}`, warn: d <= 5 };
}

export function QuotesScreen({ open }: { open: (id: string) => void }) {
  const { jobs, clients, settings, saveJob } = useStore();
  const [filter, setFilter] = useState<Filter>('open');

  const rows = jobs.map(j => ({ j, total: quoteFor(j, settings).totalPrice, stage: stageOf(j.status), client: clients.find(c => c.id === j.clientId) }));
  const sum = (st: QuoteStage) => rows.filter(r => r.stage === st).reduce((a, r) => ({ n: a.n + 1, total: a.total + r.total }), { n: 0, total: 0 });
  const sent = sum('sent'), drafts = sum('draft'), won = sum('won');

  const shown = rows
    .filter(r => filter === 'all' || (filter === 'open' ? r.stage !== 'won' : r.stage === filter))
    // Sent quotes closest to expiring first, then drafts (newest first), then won jobs (newest first)
    .sort((a, b) => {
      const rank = { sent: 0, draft: 1, won: 2 };
      if (a.stage !== b.stage) return rank[a.stage] - rank[b.stage];
      if (a.stage === 'sent') return (daysLeft(a.j) ?? 99) - (daysLeft(b.j) ?? 99);
      return b.j.createdAt.localeCompare(a.j.createdAt);
    });

  const stats: [string, string, string, Filter][] = [
    ['Waiting', money(sent.total), `${sent.n} sent`, 'sent'],
    ['Drafts', money(drafts.total), `${drafts.n} not sent yet`, 'draft'],
    ['Won', money(won.total), `${won.n} approved`, 'won'],
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">Quotes</h1>
        <p className="text-sm text-slate-500">Follow up before they expire ({VALID_DAYS} days after sending).</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {stats.map(([l, v, sub, f]) => (
          <button key={l} onClick={() => setFilter(f)} className={`rounded-2xl border bg-white p-3 text-left ${filter === f ? 'border-mint-500 ring-1 ring-mint-500' : 'border-line'}`}>
            <div className="truncate text-xs text-slate-500">{l}</div>
            <div id={`q-${f}`} className="font-display text-lg font-semibold tabular-nums">{v}</div>
            <div className="truncate text-xs text-slate-500">{sub}</div>
          </button>
        ))}
      </div>

      <div className="no-scrollbar overflow-x-auto"><Segmented value={filter} onChange={setFilter} options={FILTERS} /></div>

      {shown.length === 0 && <Card><p className="text-sm text-slate-500">No quotes here.</p></Card>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ j, total, stage, client }) => {
          const w = when(j);
          return (
            <div key={j.id} className="rounded-2xl border border-line bg-white p-4">
              <button onClick={() => open(j.id)} className="block w-full text-left">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-400">{j.docNo ? `Q-${j.docNo}` : 'No number yet'}</div>
                    <div className="truncate font-semibold">{j.title}</div>
                    <div className="truncate text-sm text-slate-500">{client?.name}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-display text-lg font-semibold tabular-nums">{money(total)}</div>
                    <StatusPill s={j.status} />
                  </div>
                </div>
                <div className={`mt-2 text-sm ${w.warn ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>{w.text}</div>
              </button>
              {stage !== 'won' && (
                <div className="mt-3 flex gap-2">
                  {stage === 'sent'
                    ? <Btn kind="primary" className="flex-1" onClick={() => saveJob({ ...j, ...statusPatch(j, 'Approved') })}>Mark approved</Btn>
                    : <Btn kind="primary" className="flex-1" onClick={() => open(j.id)}>Send quote</Btn>}
                  {stage === 'sent' && client?.phone && <a href={`sms:${client.phone.replace(/[^\d+]/g, '')}`} className="grid min-h-11 place-items-center rounded-xl bg-mint-50 px-4 text-sm font-semibold text-mint-700">Text</a>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
