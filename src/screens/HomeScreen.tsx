import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { dashboard, MonthBar } from '../lib/dashboard';
import { Card, Btn, Label, money } from '../ui';

const longDate = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const dayOf = (iso: string) => new Date(iso + 'T00:00:00');
const greeting = (h: number) => h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

/** One headline number. */
function Stat({ id, label, value, sub, onClick }: { id: string; label: string; value: string; sub?: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="rounded-2xl border border-line bg-white p-4 text-left transition active:scale-[.99]">
      <div className="text-xs text-slate-500">{label}</div>
      <div id={id} className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </button>
  );
}

/** Won work per month: one series, one hue, tap a bar to read it. The current month is labeled. */
function WonChart({ months }: { months: MonthBar[] }) {
  const [pick, setPick] = useState(months.length - 1);
  const max = Math.max(...months.map(m => m.won), 1);
  const H = 96;
  const sel = months[pick];
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <span className="text-sm text-slate-500">{sel.label} {sel.key.slice(0, 4)}</span>
        <span className="text-sm tabular-nums"><span className="font-semibold">{money(sel.won)}</span>
          <span className="text-slate-500"> · {sel.jobs} job{sel.jobs === 1 ? '' : 's'}{sel.won ? ` · ${money(sel.profit)} profit` : ''}</span></span>
      </div>
      <div className="flex items-end gap-2 border-b border-line" style={{ height: H }} role="list" aria-label="Won per month">
        {months.map((m, i) => (
          <button key={m.key} role="listitem" onClick={() => setPick(i)} aria-label={`${m.label}: ${money(m.won)}`}
            className="flex h-full min-w-0 flex-1 items-end justify-center" style={{ minHeight: 0 }}>
            <span className={`block w-full rounded-t ${i === pick ? 'bg-mint-700' : 'bg-mint-500'}`}
              style={{ maxWidth: 24, height: m.won ? Math.max(4, m.won / max * (H - 4)) : 2, opacity: m.won ? 1 : 0.5 }} />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2">
        {months.map((m, i) => <span key={m.key} className={`flex-1 text-center text-xs ${i === pick ? 'font-semibold text-ink' : 'text-slate-500'}`}>{m.label}</span>)}
      </div>
    </div>
  );
}

export function HomeScreen({ openJob, go, newQuote }: {
  openJob: (id: string, step: 'send' | 'details' | 'draw') => void; go: (to: 'jobs' | 'quotes' | 'clients') => void; newQuote: () => void;
}) {
  const { jobs, clients, settings } = useStore();
  const now = new Date();
  const d = useMemo(() => dashboard(jobs, settings), [jobs, settings]);
  const clientOf = (id: string) => clients.find(c => c.id === id);

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-8">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm text-slate-500">{longDate(now)}</div>
          <h1 className="font-display text-2xl font-semibold">{greeting(now.getHours())}</h1>
        </div>
        <Btn kind="primary" className="shrink-0 whitespace-nowrap" onClick={newQuote}>+ New quote</Btn>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat id="h-won" label="Won this month" value={money(d.wonThisMonth.total)} sub={`${d.wonThisMonth.n} job${d.wonThisMonth.n === 1 ? '' : 's'}`} onClick={() => go('quotes')} />
        <Stat id="h-profit" label="Profit this month" value={money(d.profitThisMonth)} sub={d.margin === null ? 'No jobs won yet' : `${d.margin.toFixed(0)}% margin`} />
        <Stat id="h-owed" label="Owed to you" value={money(d.owed)} sub="Approved, not paid" onClick={() => go('clients')} />
        <Stat id="h-waiting" label="Waiting on clients" value={money(d.waiting.total)} sub={`${d.waiting.n} quote${d.waiting.n === 1 ? '' : 's'} out`} onClick={() => go('quotes')} />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <Label>Needs attention</Label>
          {d.attention.length === 0
            ? <p className="py-2 text-sm text-slate-500">All caught up.</p>
            : <ul className="divide-y divide-line">
              {d.attention.slice(0, 6).map((a, i) => (
                <li key={a.job.id + i}>
                  <button onClick={() => openJob(a.job.id, a.open)} className="flex w-full items-center gap-3 py-2.5 text-left">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${a.text.startsWith('Payment') || a.text.includes('expired') ? 'bg-red-500' : 'bg-amber-400'}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.job.title}</span>
                      <span className="block truncate text-sm text-slate-500">{a.text}</span>
                    </span>
                    <span className="text-slate-300" aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>}
        </Card>

        <Card>
          <Label>Upcoming installs</Label>
          {d.installs.length === 0
            ? <p className="py-2 text-sm text-slate-500">No install dates set. Add one on a job's Details step.</p>
            : <ul className="divide-y divide-line">
              {d.installs.slice(0, 5).map(({ j, date }) => {
                const dt = dayOf(date), c = clientOf(j.clientId);
                return (
                  <li key={j.id}>
                    <button onClick={() => openJob(j.id, 'details')} className="flex w-full items-center gap-3 py-2.5 text-left">
                      <span className="grid w-11 shrink-0 text-center leading-tight">
                        <span className="text-[11px] uppercase text-slate-500">{dt.toLocaleDateString('en-US', { month: 'short' })}</span>
                        <span className="font-display text-lg font-semibold">{dt.getDate()}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{j.title}</span>
                        <span className="block truncate text-sm text-slate-500">{[dt.toLocaleDateString('en-US', { weekday: 'short' }), c?.address || c?.name].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">›</span>
                    </button>
                  </li>
                );
              })}
            </ul>}
        </Card>
      </div>

      <Card>
        <Label>Won, last 6 months</Label>
        <WonChart months={d.months} />
      </Card>
    </div>
  );
}
