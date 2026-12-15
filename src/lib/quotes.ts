import { Job, JobStatus } from '../types';
import { VALID_DAYS } from '../send/doc';

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Change a job's status, remembering the day a quote first went out (its 30 days start then). */
export const statusPatch = (job: Job, status: JobStatus, today = new Date()): Partial<Job> =>
  status === 'Sent' && !job.sentAt ? { status, sentAt: iso(today) } : { status };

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
