// Numbers for the Home page, from jobs alone (pure: no UI, easy to test).
import { Job, Settings } from '../types';
import { quoteFor } from './pricingEngine';
import { stageOf, wonOn, jobMoney, daysLeft, installDate } from './quotes';

export interface Attention { job: Job; text: string; open: 'send' | 'details' }
export interface MonthBar { key: string; label: string; won: number; profit: number; jobs: number }

const iso = (d: Date) => d.toISOString().slice(0, 10);
const monthKey = (isoDate: string) => isoDate.slice(0, 7);

export function dashboard(jobs: Job[], s: Settings, today = new Date()) {
  const t = iso(today), thisMonth = monthKey(t);
  const rows = jobs.map(j => { const q = quoteFor(j, s); return { j, total: q.totalPrice, profit: q.profit, stage: stageOf(j.status), won: wonOn(j) }; });

  // Last 6 months of won work, oldest first
  const months: MonthBar[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const inMonth = rows.filter(r => r.won && monthKey(r.won) === key);
    months.push({ key, label: d.toLocaleDateString('en-US', { month: 'short' }), jobs: inMonth.length,
      won: inMonth.reduce((a, r) => a + r.total, 0), profit: inMonth.reduce((a, r) => a + r.profit, 0) });
  }
  const now = months[months.length - 1];
  const wonAll = rows.filter(r => r.won && monthKey(r.won) === thisMonth);
  const margin = now.won ? now.profit / now.won * 100 : null;

  const owed = rows.reduce((a, r) => a + jobMoney(r.total, r.j.status).owed, 0);
  const sent = rows.filter(r => r.stage === 'sent');
  const waiting = { total: sent.reduce((a, r) => a + r.total, 0), n: sent.length };

  // Things to do, most urgent first
  const attention: Attention[] = [];
  rows.forEach(({ j, stage }) => {
    if (j.status === 'Overdue') attention.push({ job: j, text: 'Payment overdue', open: 'send' });
    if (stage === 'sent') {
      const d = daysLeft(j, today);
      if (d !== null && d < 0) attention.push({ job: j, text: `Quote expired ${-d} day${d === -1 ? '' : 's'} ago`, open: 'send' });
      else if (d !== null && d <= 5) attention.push({ job: j, text: d === 0 ? 'Quote expires today' : `Quote expires in ${d} day${d === 1 ? '' : 's'}`, open: 'send' });
    }
    if (stage === 'draft' && j.createdAt <= iso(new Date(today.getTime() - 3 * 86400000))) attention.push({ job: j, text: 'Draft not sent yet', open: 'send' });
    if ((j.status === 'Approved' || j.status === 'Deposit Paid') && !installDate(j)) attention.push({ job: j, text: 'Approved, no install date', open: 'details' });
  });
  const rank = (a: Attention) => a.text.startsWith('Payment') ? 0 : a.text.includes('expire') ? 1 : a.text.startsWith('Approved') ? 2 : 3;
  attention.sort((a, b) => rank(a) - rank(b));

  const installs = rows
    .map(r => ({ j: r.j, date: installDate(r.j) }))
    .filter((x): x is { j: Job; date: string } => !!x.date && x.date >= t)
    .sort((a, b) => a.date.localeCompare(b.date));

  return { months, wonThisMonth: { total: now.won, n: wonAll.length }, profitThisMonth: now.profit, margin, owed, waiting, attention, installs };
}
