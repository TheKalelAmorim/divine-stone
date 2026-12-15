import { Job, JobStatus } from '../types';
import { VALID_DAYS } from '../send/doc';

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Change a job's status, remembering the day a quote first went out (its 30 days start then). */
export const statusPatch = (job: Job, status: JobStatus, today = new Date()): Partial<Job> => {
  const p: Partial<Job> = { status };
  if (status === 'Sent' && !job.sentAt) p.sentAt = iso(today);
  if (status === 'Draft' || status === 'Sent') p.approvedAt = undefined;                 // un-approved
  else if (!job.approvedAt) p.approvedAt = iso(today);                                 // won today
  return p;
};
/** The day a job was won (older jobs without a date: the day it was made). Null while not won. */
export const wonOn = (j: Job): string | null => stageOf(j.status) === 'won' ? (j.approvedAt ?? j.createdAt) : null;

/** What a job is worth and what has come in, from its status (50% deposit, 50% at installation). */
export function jobMoney(total: number, s: JobStatus) {
  const paid = s === 'Paid in Full' ? total : s === 'Deposit Paid' ? Math.round(total / 2 * 100) / 100 : 0;
  const owed = s === 'Approved' || s === 'Deposit Paid' || s === 'Overdue' ? total - paid : 0;
  return { total, paid, owed };
}

export type QuoteStage = 'draft' | 'sent' | 'won';
export const stageOf = (s: JobStatus): QuoteStage => s === 'Draft' ? 'draft' : s === 'Sent' ? 'sent' : 'won';

/** Days left before a sent quote expires (negative once it has). Null when it was never sent. */
export function daysLeft(job: Job, today = new Date()): number | null {
  const sent = job.sentAt ?? (job.status === 'Sent' ? job.createdAt : undefined); // older jobs: assume sent the day made
  if (!sent) return null;
  const end = new Date(sent + 'T00:00:00'); end.setDate(end.getDate() + VALID_DAYS);
  const t = new Date(iso(today) + 'T00:00:00');
  return Math.round((end.getTime() - t.getTime()) / 86400000);
}

/** The job's installation day (ISO), if one is set. */
export const installDate = (j: Job): string | null => j.phases.find(p => p.key === 'installation')?.start ?? null;
/** Set or clear the installation day (kept as the job's installation phase). */
export function withInstallDate(j: Job, date: string): Partial<Job> {
  const rest = j.phases.filter(p => p.key !== 'installation');
  return { phases: date ? [...rest, { key: 'installation', start: date, end: date }] : rest };
}
