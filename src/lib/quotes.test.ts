import { describe, it, expect } from 'vitest';
import { statusPatch, daysLeft, stageOf } from './quotes';
import { Job } from '../types';

const job = (p: Partial<Job>) => ({ id: 'j', title: 't', clientId: 'c', createdAt: '2026-12-01', status: 'Draft', pieces: [], phases: [], notes: '', ...p } as unknown as Job);
const day = (s: string) => new Date(s + 'T12:00:00');

describe('quotes', () => {
  it('remembers the first day a quote was sent', () => {
    expect(statusPatch(job({}), 'Sent', day('2026-12-10'))).toEqual({ status: 'Sent', sentAt: '2026-12-10' });
    expect(statusPatch(job({ sentAt: '2026-12-02' }), 'Sent', day('2026-12-10'))).toEqual({ status: 'Sent' });
    expect(statusPatch(job({}), 'Approved')).toEqual({ status: 'Approved' });
  });
  it('counts the 30 days from sending', () => {
    expect(daysLeft(job({ status: 'Sent', sentAt: '2026-12-01' }), day('2026-12-01'))).toBe(30);
    expect(daysLeft(job({ status: 'Sent', sentAt: '2026-12-01' }), day('2026-12-31'))).toBe(0);
    expect(daysLeft(job({ status: 'Sent', sentAt: '2026-12-01' }), day('2027-01-03'))).toBe(-3);
    expect(daysLeft(job({ status: 'Sent' }), day('2026-12-11'))).toBe(20); // older job: from the day it was made
    expect(daysLeft(job({}), day('2026-12-11'))).toBeNull();
  });
  it('groups statuses', () => {
    expect(['Draft', 'Sent', 'Approved', 'Deposit Paid', 'Paid in Full', 'Overdue'].map(s => stageOf(s as Job['status']))).toEqual(['draft', 'sent', 'won', 'won', 'won', 'won']);
  });
});
