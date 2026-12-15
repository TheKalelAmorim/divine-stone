import { describe, it, expect } from 'vitest';
import { dashboard } from './dashboard';
import { defaultSettings, seedData } from '../seed';
import { quoteFor } from './pricingEngine';
import { Job } from '../types';

const s = defaultSettings();
const base = seedData(s).jobs[0];
const job = (p: Partial<Job>): Job => ({ ...base, id: Math.random().toString(36), phases: [], ...p });
const today = new Date('2026-12-15T12:00:00');

describe('dashboard', () => {
  it('counts won work in the month it was approved', () => {
    const a = job({ status: 'Approved', approvedAt: '2026-12-03', createdAt: '2026-11-20' });
    const b = job({ status: 'Paid in Full', approvedAt: '2026-11-10', createdAt: '2026-11-01' });
    const c = job({ status: 'Sent', createdAt: '2026-12-01', sentAt: '2026-12-01' });
    const d = dashboard([a, b, c], s, today);
    const total = quoteFor(a, s).totalPrice;
    expect(d.wonThisMonth).toEqual({ total, n: 1 });
    expect(d.months.map(m => m.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(d.months[4].won).toBe(quoteFor(b, s).totalPrice);
    expect(d.owed).toBe(total);                 // approved, nothing paid; paid-in-full owes nothing
    expect(d.waiting.n).toBe(1);
  });
  it('flags what needs attention, most urgent first', () => {
    const d = dashboard([
      job({ status: 'Draft', createdAt: '2026-12-01' }),
      job({ status: 'Sent', createdAt: '2026-11-01', sentAt: '2026-11-12' }),      // 30 days -> Dec 12: expired 3 days ago
      job({ status: 'Approved', approvedAt: '2026-12-10' }),                       // no install date
      job({ status: 'Overdue', approvedAt: '2026-10-01' }),
    ], s, today);
    expect(d.attention.map(a => a.text)).toEqual(['Payment overdue', 'Quote expired 3 days ago', 'Approved, no install date', 'Draft not sent yet']);
  });
  it('lists upcoming installs soonest first, skipping past ones', () => {
    const at = (start: string) => [{ key: 'installation' as const, start, end: start }];
    const d = dashboard([job({ phases: at('2026-12-20') }), job({ phases: at('2026-12-10') }), job({ phases: at('2026-12-16') })], s, today);
    expect(d.installs.map(i => i.date)).toEqual(['2026-12-16', '2026-12-20']);
  });
});
